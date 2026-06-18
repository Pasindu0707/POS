import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { PaymentMethod, Prisma, TransactionSource } from '@prisma/client';
import { CheckoutEngine, EngineInput } from './checkout.engine';
import { TenantContextService } from '../../common/tenant-context/tenant-context.service';
import { InventoryService } from '../inventory/inventory.service';
import { TenantPrismaClient } from '../../prisma/tenant-prisma.provider';

const TENANT = '11111111-1111-4111-8111-111111111111';
const PRODUCT = '33333333-3333-4333-8333-333333333333';
const EMPLOYEE = '44444444-4444-4444-8444-444444444444';
const BRANCH = '55555555-5555-4555-8555-555555555555';

function productRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: PRODUCT,
    sku: 'SKU-1',
    name: 'Espresso',
    price: new Prisma.Decimal('3.50'),
    tax_rate: new Prisma.Decimal('0.08'),
    stock_qty: 10,
    low_stock_threshold: 5,
    is_active: true,
    ...overrides,
  };
}

function branchStockRows(qty: number) {
  return [{ id: 'bs-1', tenantId: TENANT, locationId: BRANCH, productId: PRODUCT, qty }];
}

describe('CheckoutEngine (transactional integrity)', () => {
  let tenantContext: TenantContextService;
  let inventoryService: { emitLowStockIfNeeded: jest.Mock };
  let tx: {
    $queryRaw: jest.Mock;
    product: { update: jest.Mock };
    branchStock: { findMany: jest.Mock; update: jest.Mock; create: jest.Mock };
    inventoryLog: { createMany: jest.Mock };
    payment: { create: jest.Mock };
    transaction: { create: jest.Mock; findUniqueOrThrow: jest.Mock };
  };
  let db: {
    transaction: { findFirst: jest.Mock };
    customer: { findUnique: jest.Mock };
    $transaction: jest.Mock;
  };
  let engine: CheckoutEngine;
  let committed: boolean;

  const baseInput = (): EngineInput => ({
    employeeId: EMPLOYEE,
    branchId: BRANCH,
    items: [{ productId: PRODUCT, qty: 2 }],
    payments: [{ method: PaymentMethod.CASH, cashReceived: 20 }],
    idempotencyKey: 'idem-key-0001',
    source: TransactionSource.POS,
  });

  beforeEach(() => {
    tenantContext = new TenantContextService();
    inventoryService = { emitLowStockIfNeeded: jest.fn() };
    committed = false;

    tx = {
      // Content-aware: the engine raw-locks products, gift cards and customers.
      $queryRaw: jest.fn().mockImplementation((strings: TemplateStringsArray) => {
        const sql = Array.isArray(strings) ? strings.join(' ') : String(strings);
        if (sql.includes('gift_cards')) return Promise.resolve([{ id: 'gc1', balance: new Prisma.Decimal('5.00') }]);
        if (sql.includes('customers')) return Promise.resolve([{ id: 'cust-1' }]);
        return Promise.resolve([productRow()]);
      }),
      product: {
        update: jest.fn().mockResolvedValue({ ...productRow(), stockQty: 8, tenantId: TENANT }),
      },
      branchStock: {
        findMany: jest.fn().mockResolvedValue(branchStockRows(10)),
        update: jest.fn().mockResolvedValue({}),
        create: jest.fn().mockResolvedValue({}),
      },
      inventoryLog: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
      payment: { create: jest.fn().mockResolvedValue({}) },
      transaction: {
        create: jest.fn().mockImplementation(async (args) => {
          committed = true;
          return { ...args.data, lineItems: args.data.lineItems.create };
        }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 'tx', lineItems: [], payments: [] }),
      },
    };
    db = {
      transaction: { findFirst: jest.fn().mockResolvedValue(null) },
      customer: { findUnique: jest.fn() },
      // Emulates Prisma interactive transaction semantics: if the callback
      // throws, nothing inside is committed.
      $transaction: jest.fn().mockImplementation(async (fn: (t: unknown) => unknown) => fn(tx)),
    };
    engine = new CheckoutEngine(
      db as unknown as TenantPrismaClient,
      tenantContext,
      inventoryService as unknown as InventoryService,
    );
  });

  const run = <T>(fn: () => Promise<T>) =>
    tenantContext.run({ tenantId: TENANT }, fn);

  it('snapshots the catalog price, tax and discount into line items at checkout time', async () => {
    const result = await run(() => engine.execute(baseInput()));
    expect(result.replayed).toBe(false);

    const created = tx.transaction.create.mock.calls[0][0].data;
    const line = created.lineItems.create[0];
    expect(line.unitPriceSnapshot.toFixed(2)).toBe('3.50');
    expect(line.taxRateSnapshot.toString()).toBe('0.08');
    // 2 × 3.50 = 7.00 subtotal, 0.56 tax, 7.56 total
    expect(created.subtotal.toFixed(2)).toBe('7.00');
    expect(created.taxTotal.toFixed(2)).toBe('0.56');
    expect(created.total.toFixed(2)).toBe('7.56');
    expect(created.tenantId).toBe(TENANT);
  });

  it('rejects insufficient stock and never reaches the commit step', async () => {
    tx.branchStock.findMany.mockResolvedValue(branchStockRows(1));
    await expect(run(() => engine.execute(baseInput()))).rejects.toThrow(ConflictException);
    expect(committed).toBe(false);
    expect(tx.transaction.create).not.toHaveBeenCalled();
  });

  it('aborts the whole stack when stock deduction fails mid-flight (rollback path)', async () => {
    tx.product.update.mockRejectedValue(new Error('deadlock detected'));
    await expect(run(() => engine.execute(baseInput()))).rejects.toThrow('deadlock detected');
    expect(tx.transaction.create).not.toHaveBeenCalled();
  });

  it('rejects unknown products inside the lock step', async () => {
    tx.$queryRaw.mockResolvedValue([]);
    await expect(run(() => engine.execute(baseInput()))).rejects.toThrow(NotFoundException);
    expect(tx.product.update).not.toHaveBeenCalled();
  });

  it('replays idempotently when the idempotency key already exists', async () => {
    db.transaction.findFirst.mockResolvedValue({ id: 'existing', lineItems: [], payments: [] });
    const result = await run(() => engine.execute(baseInput()));
    expect(result.replayed).toBe(true);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('allows negative stock for offline sync and reports the conflict', async () => {
    tx.branchStock.findMany.mockResolvedValue(branchStockRows(1));
    const result = await run(() =>
      engine.execute({ ...baseInput(), allowNegativeStock: true, source: TransactionSource.OFFLINE_SYNC }),
    );
    expect(result.stockConflicts).toEqual([{ productId: PRODUCT, resultingStock: -1 }]);
    expect(committed).toBe(true);
  });

  it('refuses to run without a tenant context', async () => {
    await expect(engine.execute(baseInput())).rejects.toThrow(
      'Tenant context has not been resolved',
    );
  });

  it('settles a split tender (cash + card) and writes one payment row per tender', async () => {
    // total = 2 × 3.50 + 8% tax = 7.56
    const result = await run(() =>
      engine.execute({
        ...baseInput(),
        payments: [
          { method: PaymentMethod.CASH, amount: 4.56, cashReceived: 5 },
          { method: PaymentMethod.VISA, amount: 3.0 },
        ],
      }),
    );
    expect(result.replayed).toBe(false);
    expect(committed).toBe(true);
    expect(tx.payment.create).toHaveBeenCalledTimes(2);
  });

  it('rejects tenders that do not sum to the total', async () => {
    await expect(
      run(() =>
        engine.execute({
          ...baseInput(),
          payments: [{ method: PaymentMethod.VISA, amount: 5.0 }],
        }),
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects a gift-card tender that exceeds the locked card balance', async () => {
    // $queryRaw returns a gift card with a $5.00 balance; the bill is $7.56.
    await expect(
      run(() =>
        engine.execute({
          ...baseInput(),
          payments: [{ method: PaymentMethod.GIFT_CARD, amount: 7.56, giftCardCode: 'GC1' }],
        }),
      ),
    ).rejects.toThrow(BadRequestException);
  });
});
