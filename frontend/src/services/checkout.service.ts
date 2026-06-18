import { applyLocalStockMovement, db } from '../db/pos-database';
import { computeCartTotals, lineTotal, round2 } from '../lib/money';
import { newIdempotencyKey, uuidv4 } from '../lib/uuid';
import type {
  CartLine,
  CheckoutPaymentInput,
  LocalLineItem,
  LocalTransaction,
  OfflineTransactionPayload,
  ReceiptPayment,
  SyncQueueRow,
  Tender,
} from '../types';
import { runCardPaymentFlow } from './payments.service';
import { checkoutOnline } from './sales.service';

export interface CheckoutRequest {
  lines: CartLine[];
  employeeId: string;
  tenantId: string;
  customerId: string | null;
  /** One or more tenders that together cover the total (split tender). */
  tenders: Tender[];
}

export interface CheckoutReceipt {
  transaction: LocalTransaction;
  lineItems: LocalLineItem[];
  changeGiven: number | null;
  payments: ReceiptPayment[];
}

export class CheckoutError extends Error {}

function buildLineItems(transactionId: string, lines: CartLine[]): LocalLineItem[] {
  return lines.map((line) => ({
    id: uuidv4(),
    transaction_id: transactionId,
    product_id: line.productId,
    product_name: line.name,
    product_sku: line.sku,
    qty: line.qty,
    unit_price_snapshot: line.unitPriceSnapshot,
    tax_rate_snapshot: line.taxRateSnapshot,
    discount_snapshot: line.discountSnapshot,
    line_total: lineTotal(line),
  }));
}

function wireItems(lines: CartLine[]): { productId: string; qty: number; discount?: number }[] {
  return lines.map((line) => ({
    productId: line.productId,
    qty: line.qty,
    ...(line.discountSnapshot > 0 ? { discount: line.discountSnapshot } : {}),
  }));
}

/**
 * CASH path — fully offline-capable. One atomic Dexie transaction writes the
 * transaction, line items, the /sync/flush job, and the stock mirror decrement.
 * Used only when the SOLE tender is cash.
 */
export async function checkoutCash(request: CheckoutRequest): Promise<CheckoutReceipt> {
  if (request.lines.length === 0) throw new CheckoutError('Cart is empty');
  const cash = request.tenders[0];
  const totals = computeCartTotals(request.lines);
  const cashReceived = round2(cash.cashReceived ?? totals.total);
  if (cashReceived < totals.total) {
    throw new CheckoutError(
      `Cash received (${cashReceived.toFixed(2)}) is less than total (${totals.total.toFixed(2)})`,
    );
  }

  const transactionId = uuidv4();
  const idempotencyKey = newIdempotencyKey();
  const createdAt = new Date().toISOString();
  const changeGiven = round2(cashReceived - totals.total);

  const transaction: LocalTransaction = {
    id: transactionId,
    employee_id: request.employeeId,
    customer_id: request.customerId,
    subtotal: totals.subtotal,
    tax_total: totals.taxTotal,
    discount_total: totals.discountTotal,
    total: totals.total,
    status: 'COMPLETED',
    payment_status: 'PAID',
    payment_method: 'CASH',
    cash_received: cashReceived,
    change_given: changeGiven,
    idempotency_key: idempotencyKey,
    created_at: createdAt,
    synced: 0,
    tenant_id: request.tenantId,
  };

  const lineItems = buildLineItems(transactionId, request.lines);

  const wirePayload: OfflineTransactionPayload = {
    id: transactionId,
    clientCreatedAt: createdAt,
    ...(request.customerId ? { customerId: request.customerId } : {}),
    idempotencyKey,
    items: lineItems.map((item) => ({
      productId: item.product_id,
      qty: item.qty,
      unitPriceSnapshot: item.unit_price_snapshot,
      taxRateSnapshot: item.tax_rate_snapshot,
      discount: item.discount_snapshot,
    })),
    payment: { method: 'CASH', cashReceived },
  };

  const queueRow: SyncQueueRow = {
    id: uuidv4(),
    payload_type: 'TRANSACTION',
    payload: JSON.stringify(wirePayload),
    status: 'PENDING',
    retry_count: 0,
    created_at: createdAt,
  };

  await db.transaction('rw', [db.local_transactions, db.local_line_items, db.sync_queue], async () => {
    await db.local_transactions.add(transaction);
    await db.local_line_items.bulkAdd(lineItems);
    await db.sync_queue.add(queueRow);
  });

  await applyLocalStockMovement(lineItems.map((item) => ({ product_id: item.product_id, qty: item.qty })));

  return {
    transaction,
    lineItems,
    changeGiven,
    payments: [{ method: 'CASH', amount: totals.total, cashReceived, changeGiven }],
  };
}

/**
 * CARD path — single Stripe Terminal tender; requires connectivity. Drives the
 * backend with the client UUID so the record is born synced.
 */
export async function checkoutCard(
  request: CheckoutRequest,
  onStage?: (stage: 'CHECKOUT' | 'TOKEN' | 'INTENT' | 'CONFIRM') => void,
): Promise<CheckoutReceipt> {
  if (request.lines.length === 0) throw new CheckoutError('Cart is empty');
  const totals = computeCartTotals(request.lines);
  const transactionId = uuidv4();
  const idempotencyKey = newIdempotencyKey();
  const createdAt = new Date().toISOString();

  onStage?.('CHECKOUT');
  await checkoutOnline({
    id: transactionId,
    items: wireItems(request.lines),
    ...(request.customerId ? { customerId: request.customerId } : {}),
    idempotencyKey,
    payments: [{ method: 'CARD_TERMINAL' }],
  });

  await runCardPaymentFlow(transactionId, onStage);

  const transaction = mirrorTransaction(request, transactionId, idempotencyKey, createdAt, totals, 'CARD_TERMINAL');
  const lineItems = buildLineItems(transactionId, request.lines);
  await persistMirror(transaction, lineItems);

  return {
    transaction,
    lineItems,
    changeGiven: null,
    payments: [{ method: 'CARD_TERMINAL', amount: totals.total }],
  };
}

/**
 * ONLINE multi-tender path — split tender and the manual/gift-card/loyalty
 * methods. The backend settles every tender atomically; the result is mirrored
 * into Dexie as already-synced.
 */
export async function checkoutTender(request: CheckoutRequest): Promise<CheckoutReceipt> {
  if (request.lines.length === 0) throw new CheckoutError('Cart is empty');
  const totals = computeCartTotals(request.lines);
  const transactionId = uuidv4();
  const idempotencyKey = newIdempotencyKey();
  const createdAt = new Date().toISOString();

  const payments: CheckoutPaymentInput[] = request.tenders.map((t) => ({
    method: t.method,
    amount: t.amount,
    ...(t.cashReceived !== undefined ? { cashReceived: t.cashReceived } : {}),
    ...(t.giftCardCode ? { giftCardCode: t.giftCardCode } : {}),
  }));

  await checkoutOnline({
    id: transactionId,
    items: wireItems(request.lines),
    ...(request.customerId ? { customerId: request.customerId } : {}),
    idempotencyKey,
    payments,
  });

  const primary = request.tenders[0]?.method ?? 'CASH';
  const transaction = mirrorTransaction(request, transactionId, idempotencyKey, createdAt, totals, primary);
  const lineItems = buildLineItems(transactionId, request.lines);
  await persistMirror(transaction, lineItems);

  const receiptPayments: ReceiptPayment[] = request.tenders.map((t) => ({
    method: t.method,
    amount: t.amount,
    cashReceived: t.cashReceived,
    changeGiven: t.cashReceived !== undefined ? round2(t.cashReceived - t.amount) : undefined,
  }));

  return { transaction, lineItems, changeGiven: null, payments: receiptPayments };
}

function mirrorTransaction(
  request: CheckoutRequest,
  transactionId: string,
  idempotencyKey: string,
  createdAt: string,
  totals: ReturnType<typeof computeCartTotals>,
  method: LocalTransaction['payment_method'],
): LocalTransaction {
  return {
    id: transactionId,
    employee_id: request.employeeId,
    customer_id: request.customerId,
    subtotal: totals.subtotal,
    tax_total: totals.taxTotal,
    discount_total: totals.discountTotal,
    total: totals.total,
    status: 'COMPLETED',
    payment_status: 'PAID',
    payment_method: method,
    cash_received: null,
    change_given: null,
    idempotency_key: idempotencyKey,
    created_at: createdAt,
    synced: 1,
    tenant_id: request.tenantId,
  };
}

async function persistMirror(transaction: LocalTransaction, lineItems: LocalLineItem[]): Promise<void> {
  await db.transaction('rw', [db.local_transactions, db.local_line_items], async () => {
    await db.local_transactions.add(transaction);
    await db.local_line_items.bulkAdd(lineItems);
  });
  await applyLocalStockMovement(lineItems.map((item) => ({ product_id: item.product_id, qty: item.qty })));
}
