import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  GiftCardTxnType,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  Transaction,
  TransactionSource,
  TransactionStatus,
} from '@prisma/client';
import { randomUUID } from 'crypto';
import { TENANT_PRISMA, TenantPrismaClient } from '../../prisma/tenant-prisma.provider';
import { TenantContextService } from '../../common/tenant-context/tenant-context.service';
import { InventoryService } from '../inventory/inventory.service';

export interface EngineItem {
  productId: string;
  qty: number;
  /** Absolute discount for the whole line. */
  discount?: number;
  /**
   * Offline clients snapshot prices at the moment of the offline sale.
   * When provided (sync path), these are trusted over the live catalog so the
   * historical record reflects what the customer actually paid.
   */
  unitPriceSnapshot?: number;
  taxRateSnapshot?: number;
}

export interface EnginePayment {
  method: PaymentMethod;
  /** Portion of the bill paid by this tender. Omit on a single tender to take the full total. */
  amount?: number;
  /** CASH only — tendered amount, used to compute change. */
  cashReceived?: number;
  /** GIFT_CARD only — the card code being redeemed. */
  giftCardCode?: string;
}

export interface EngineInput {
  transactionId?: string;
  employeeId: string;
  customerId?: string;
  /** The branch the sale belongs to — stock is deducted from THIS location. */
  branchId: string;
  items: EngineItem[];
  /** One or more tenders that together must cover the total (split tender). */
  payments: EnginePayment[];
  idempotencyKey: string;
  source: TransactionSource;
  clientCreatedAt?: Date;
  /** Offline sales already happened physically — never reject them for stock. */
  allowNegativeStock?: boolean;
}

interface ResolvedPayment {
  method: PaymentMethod;
  amount: Prisma.Decimal;
  cashReceived?: number;
  giftCardCode?: string;
}

export interface EngineResult {
  transaction: Transaction & { lineItems: unknown[]; payments: unknown[] };
  /** True when the idempotency key matched an existing transaction (no-op replay). */
  replayed: boolean;
  stockConflicts: { productId: string; resultingStock: number }[];
}

interface LockedProductRow {
  id: string;
  sku: string;
  name: string;
  price: Prisma.Decimal;
  tax_rate: Prisma.Decimal;
  stock_qty: number;
  low_stock_threshold: number;
  is_active: boolean;
}

const money = (value: Prisma.Decimal | number | string): Prisma.Decimal =>
  new Prisma.Decimal(value).toDecimalPlaces(2);

/**
 * The single write-path for sales. Executes the full checkout as one strict
 * ACID transaction:
 *   1. SELECT ... FOR UPDATE row locks on all products in the cart
 *   2. price/tax/discount snapshot into line items (millisecond of checkout)
 *   3. stock deduction + append-only inventory logs
 *   4. transaction + payment records
 * Any failure rolls back every step.
 */
@Injectable()
export class CheckoutEngine {
  constructor(
    @Inject(TENANT_PRISMA) private readonly db: TenantPrismaClient,
    private readonly tenantContext: TenantContextService,
    private readonly inventoryService: InventoryService,
  ) {}

  async execute(input: EngineInput): Promise<EngineResult> {
    const tenantId = this.tenantContext.requireTenantId();

    const branchId = input.branchId;
    if (!branchId) {
      throw new BadRequestException(
        'This sale has no branch context — assign the cashier to a branch first',
      );
    }

    // Idempotency / offline replay: the same key or client UUID returns the
    // already-committed transaction instead of double-charging.
    const replayed = await this.findExisting(input);
    if (replayed) {
      return { transaction: replayed, replayed: true, stockConflicts: [] };
    }

    if (input.customerId) {
      const customer = await this.db.customer.findUnique({ where: { id: input.customerId } });
      if (!customer) throw new NotFoundException('Customer not found');
    }

    const transactionId = input.transactionId ?? randomUUID();
    const stockConflicts: { productId: string; resultingStock: number }[] = [];
    const lowStockCandidates: Parameters<InventoryService['emitLowStockIfNeeded']>[0][] = [];

    const transaction = await this.db.$transaction(
      async (tx) => {
        const productIds = [...new Set(input.items.map((i) => i.productId))];

        // Step 1 — lock the product rows for the duration of the transaction.
        // Raw SQL must scope tenant_id manually (extensions do not cover raw).
        const locked = await tx.$queryRaw<LockedProductRow[]>`
          SELECT id, sku, name, price, tax_rate, stock_qty, low_stock_threshold, is_active
          FROM public.products
          WHERE tenant_id = ${tenantId}::uuid AND id = ANY(${productIds}::uuid[])
          FOR UPDATE`;

        const byId = new Map(locked.map((row) => [row.id, row]));
        for (const item of input.items) {
          const row = byId.get(item.productId);
          if (!row) {
            throw new NotFoundException(`Product ${item.productId} not found in this store`);
          }
          if (!row.is_active) {
            throw new BadRequestException(`Product "${row.name}" is inactive`);
          }
        }

        // Per-branch stock rows for this sale's branch (the products are locked
        // above, which serialises concurrent sales of the same product).
        const branchStockRows = await tx.branchStock.findMany({
          where: { locationId: branchId, productId: { in: productIds } },
        });
        const branchStockById = new Map(branchStockRows.map((row) => [row.productId, row]));

        // Aggregate quantities per product (cart may repeat a product).
        const qtyByProduct = new Map<string, number>();
        for (const item of input.items) {
          qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) ?? 0) + item.qty);
        }

        // Step 1b — stock validation under lock, against THIS branch's stock.
        for (const [productId, qty] of qtyByProduct) {
          const row = byId.get(productId)!;
          const have = branchStockById.get(productId)?.qty ?? 0;
          const resulting = have - qty;
          if (resulting < 0) {
            if (!input.allowNegativeStock) {
              throw new ConflictException(
                `Insufficient stock for "${row.name}" (${row.sku}) at this branch: have ${have}, need ${qty}`,
              );
            }
            stockConflicts.push({ productId, resultingStock: resulting });
          }
        }

        // Step 2 — snapshot price metrics into line items NOW.
        let subtotal = new Prisma.Decimal(0);
        let taxTotal = new Prisma.Decimal(0);
        let discountTotal = new Prisma.Decimal(0);

        const lineItemRows = input.items.map((item) => {
          const row = byId.get(item.productId)!;
          const unitPrice =
            item.unitPriceSnapshot !== undefined ? money(item.unitPriceSnapshot) : money(row.price);
          const taxRate =
            item.taxRateSnapshot !== undefined
              ? new Prisma.Decimal(item.taxRateSnapshot)
              : new Prisma.Decimal(row.tax_rate);
          const discount = money(item.discount ?? 0);

          const gross = money(unitPrice.mul(item.qty));
          const taxable = Prisma.Decimal.max(gross.minus(discount), new Prisma.Decimal(0));
          const tax = money(taxable.mul(taxRate));
          const lineTotal = money(taxable.plus(tax));

          subtotal = subtotal.plus(gross);
          taxTotal = taxTotal.plus(tax);
          discountTotal = discountTotal.plus(discount);

          return {
            id: randomUUID(),
            tenantId,
            productId: item.productId,
            qty: item.qty,
            unitPriceSnapshot: unitPrice,
            taxRateSnapshot: taxRate,
            discountSnapshot: discount,
            lineTotal,
          };
        });

        const total = money(subtotal.minus(discountTotal).plus(taxTotal));

        // Allocate the tenders against the total before mutating any stock.
        const resolvedPayments = this.resolvePayments(input.payments, total);

        // Step 3 — deduct THIS branch's stock (and keep the product total in
        // sync for aggregate reports) and append inventory history.
        for (const [productId, qty] of qtyByProduct) {
          const branchRow = branchStockById.get(productId);
          if (branchRow) {
            await tx.branchStock.update({
              where: { id: branchRow.id },
              data: { qty: { decrement: qty } },
            });
          } else {
            // Only reachable for offline sales allowed to go negative.
            await tx.branchStock.create({
              data: { locationId: branchId, productId, qty: -qty } as Prisma.BranchStockUncheckedCreateInput,
            });
          }
          const updated = await tx.product.update({
            where: { id: productId },
            data: { stockQty: { decrement: qty } },
          });
          // Low-stock alert reflects the branch level, not the tenant total.
          const resultingBranchQty = (branchRow?.qty ?? 0) - qty;
          lowStockCandidates.push({ ...updated, stockQty: resultingBranchQty });
        }
        await tx.inventoryLog.createMany({
          data: [...qtyByProduct.entries()].map(([productId, qty]) => ({
            tenantId,
            productId,
            changeQty: -qty,
            reason: 'SALE' as const,
            employeeId: input.employeeId,
            locationId: branchId,
            note: input.source === TransactionSource.OFFLINE_SYNC ? 'offline sync' : null,
          })),
        });

        // Step 4 — the transaction record with nested snapshot line items.
        // Only an unsettled Stripe Terminal tender keeps the sale PENDING.
        const hasPending = resolvedPayments.some((p) => p.method === PaymentMethod.CARD_TERMINAL);
        await tx.transaction.create({
          data: {
            id: transactionId,
            tenantId,
            employeeId: input.employeeId,
            customerId: input.customerId,
            branchId,
            subtotal: money(subtotal),
            taxTotal: money(taxTotal),
            discountTotal: money(discountTotal),
            total,
            status: TransactionStatus.COMPLETED,
            paymentStatus: hasPending ? PaymentStatus.PENDING : PaymentStatus.PAID,
            source: input.source,
            clientCreatedAt: input.clientCreatedAt,
            lineItems: { create: lineItemRows },
          },
          include: { lineItems: true },
        });

        // Step 5 — each tender as its own payment row, applying gift-card and
        // loyalty deductions inside the same ACID block (rolls back together).
        for (const [index, payment] of resolvedPayments.entries()) {
          await this.applyPayment(tx, {
            tenantId,
            transactionId,
            customerId: input.customerId,
            payment,
            idempotencyKey: index === 0 ? input.idempotencyKey : `${input.idempotencyKey}#${index}`,
          });
        }

        return tx.transaction.findUniqueOrThrow({
          where: { id: transactionId },
          include: { lineItems: true, payments: true },
        });
      },
      { timeout: 15_000 },
    );

    // Post-commit side effects only — never inside the ACID block.
    for (const product of lowStockCandidates) {
      this.inventoryService.emitLowStockIfNeeded(product);
    }

    return { transaction, replayed: false, stockConflicts };
  }

  private async findExisting(input: EngineInput) {
    const orFilters: Prisma.TransactionWhereInput[] = [
      { payments: { some: { idempotencyKey: input.idempotencyKey } } },
    ];
    if (input.transactionId) {
      orFilters.push({ id: input.transactionId });
    }
    return this.db.transaction.findFirst({
      where: { OR: orFilters },
      include: { lineItems: true, payments: true },
    });
  }

  /**
   * Allocate tenders against the total. One tender may omit its amount (it takes
   * the remainder); otherwise the amounts must sum exactly to the total. Stripe
   * Terminal cannot be combined with other tenders in this version.
   */
  private resolvePayments(payments: EnginePayment[], total: Prisma.Decimal): ResolvedPayment[] {
    if (!payments || payments.length === 0) {
      throw new BadRequestException('At least one payment is required');
    }
    if (payments.some((p) => p.method === PaymentMethod.CARD_TERMINAL) && payments.length > 1) {
      throw new BadRequestException('Stripe Terminal cannot be split with other tenders');
    }

    let sumExplicit = new Prisma.Decimal(0);
    let missingIndex = -1;
    payments.forEach((p, i) => {
      if (p.amount === undefined) {
        if (missingIndex >= 0) throw new BadRequestException('Only one tender may omit its amount');
        missingIndex = i;
      } else {
        sumExplicit = sumExplicit.plus(money(p.amount));
      }
    });

    const resolved: ResolvedPayment[] = payments.map((p, i) => {
      const amount =
        i === missingIndex ? money(total.minus(sumExplicit)) : money(p.amount ?? 0);
      if (amount.lessThanOrEqualTo(0)) {
        throw new BadRequestException('Each tender amount must be positive (and not exceed the total)');
      }
      return { method: p.method, amount, cashReceived: p.cashReceived, giftCardCode: p.giftCardCode };
    });

    const sum = resolved.reduce((acc, p) => acc.plus(p.amount), new Prisma.Decimal(0));
    if (!money(sum).equals(total)) {
      throw new BadRequestException(
        `Tenders total ${money(sum).toFixed(2)} but the bill is ${total.toFixed(2)}`,
      );
    }
    return resolved;
  }

  /** Create one payment row and apply its side effects (gift card / loyalty). */
  private async applyPayment(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    tx: any,
    ctx: {
      tenantId: string;
      transactionId: string;
      customerId?: string;
      payment: ResolvedPayment;
      idempotencyKey: string;
    },
  ): Promise<void> {
    const { tenantId, transactionId, customerId, payment, idempotencyKey } = ctx;
    const status =
      payment.method === PaymentMethod.CARD_TERMINAL ? PaymentStatus.PENDING : PaymentStatus.PAID;

    let giftCardId: string | null = null;
    let cashReceived: Prisma.Decimal | null = null;
    let changeGiven: Prisma.Decimal | null = null;

    if (payment.method === PaymentMethod.CASH) {
      if (payment.cashReceived !== undefined) {
        cashReceived = money(payment.cashReceived);
        if (cashReceived.lessThan(payment.amount)) {
          throw new BadRequestException(
            `Cash received (${cashReceived.toFixed(2)}) is less than the cash due (${payment.amount.toFixed(2)})`,
          );
        }
        changeGiven = money(cashReceived.minus(payment.amount));
      }
    } else if (payment.method === PaymentMethod.GIFT_CARD) {
      if (!payment.giftCardCode) throw new BadRequestException('Gift card code is required');
      // Lock the card row so two concurrent redemptions can't over-draw it
      // (read-check-write is only safe under a row lock).
      const locked = await tx.$queryRaw<{ id: string; balance: Prisma.Decimal }[]>`
        SELECT id, balance
        FROM public.gift_cards
        WHERE tenant_id = ${tenantId}::uuid AND code = ${payment.giftCardCode} AND is_active = true
        FOR UPDATE`;
      const card = locked[0];
      if (!card) throw new NotFoundException('Gift card not found or inactive');
      if (new Prisma.Decimal(card.balance).lessThan(payment.amount)) {
        throw new BadRequestException(
          `Gift card balance (${new Prisma.Decimal(card.balance).toFixed(2)}) is less than ${payment.amount.toFixed(2)}`,
        );
      }
      await tx.giftCard.update({
        where: { id: card.id },
        data: { balance: { decrement: payment.amount } },
      });
      await tx.giftCardTxn.create({
        data: {
          tenantId,
          giftCardId: card.id,
          type: GiftCardTxnType.REDEEM,
          amount: payment.amount,
          transactionId,
          note: 'Redeemed at checkout',
        } as Prisma.GiftCardTxnUncheckedCreateInput,
      });
      giftCardId = card.id;
    } else if (payment.method === PaymentMethod.LOYALTY) {
      if (!customerId) throw new BadRequestException('Loyalty payment requires an attached customer');
      // Serialise concurrent loyalty redemptions for this customer by locking
      // their row before reading the derived points balance.
      await tx.$queryRaw`
        SELECT id FROM public.customers
        WHERE tenant_id = ${tenantId}::uuid AND id = ${customerId}::uuid
        FOR UPDATE`;
      const pointsNeeded = Math.ceil(payment.amount.toNumber() * this.redeemPointsPerCurrency());
      const balance = await this.loyaltyPointsBalance(tx, customerId);
      if (balance < pointsNeeded) {
        throw new BadRequestException(
          `Insufficient loyalty points: have ${balance}, need ${pointsNeeded}`,
        );
      }
      await tx.loyaltyRedemption.create({
        data: {
          customerId,
          transactionId,
          points: pointsNeeded,
          note: 'Redeemed at checkout',
        } as Prisma.LoyaltyRedemptionUncheckedCreateInput,
      });
    }

    await tx.payment.create({
      data: {
        tenantId,
        transactionId,
        method: payment.method,
        amount: payment.amount,
        status,
        idempotencyKey,
        giftCardId,
        cashReceived,
        changeGiven,
      } as Prisma.PaymentUncheckedCreateInput,
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async loyaltyPointsBalance(tx: any, customerId: string): Promise<number> {
    const [spendAgg, redeemedAgg] = await Promise.all([
      tx.transaction.aggregate({
        where: {
          customerId,
          status: { in: [TransactionStatus.COMPLETED, TransactionStatus.PARTIALLY_REFUNDED] },
        },
        _sum: { total: true },
      }),
      tx.loyaltyRedemption.aggregate({ where: { customerId }, _sum: { points: true } }),
    ]);
    const earnRate = Number(process.env.LOYALTY_POINTS_PER_CURRENCY_UNIT ?? '1');
    const earned = new Prisma.Decimal(spendAgg._sum.total ?? 0).mul(earnRate).floor().toNumber();
    const redeemed = redeemedAgg._sum.points ?? 0;
    return earned - redeemed;
  }

  private redeemPointsPerCurrency(): number {
    const value = Number(process.env.LOYALTY_REDEEM_POINTS_PER_CURRENCY ?? '100');
    return Number.isFinite(value) && value > 0 ? value : 100;
  }
}
