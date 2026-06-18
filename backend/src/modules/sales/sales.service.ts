import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InventoryReason,
  PaymentStatus,
  Prisma,
  TransactionSource,
  TransactionStatus,
} from '@prisma/client';
import { TENANT_PRISMA, TenantPrismaClient } from '../../prisma/tenant-prisma.provider';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { TenantContextService } from '../../common/tenant-context/tenant-context.service';
import { CheckoutEngine, EngineResult } from './checkout.engine';
import { CheckoutDto } from './dto/checkout.dto';
import { RefundDto, VoidDto } from './dto/refund.dto';

const money = (value: Prisma.Decimal | number | string): Prisma.Decimal =>
  new Prisma.Decimal(value).toDecimalPlaces(2);

@Injectable()
export class SalesService {
  constructor(
    @Inject(TENANT_PRISMA) private readonly db: TenantPrismaClient,
    private readonly engine: CheckoutEngine,
    private readonly tenantContext: TenantContextService,
  ) {}

  async checkout(dto: CheckoutDto, user: AuthUser): Promise<EngineResult> {
    const branchId = await this.resolveBranchId(user.userId);
    return this.engine.execute({
      transactionId: dto.id,
      employeeId: user.userId,
      customerId: dto.customerId,
      branchId,
      items: dto.items,
      payments: dto.payments,
      idempotencyKey: dto.idempotencyKey,
      source: TransactionSource.POS,
    });
  }

  /** The branch a sale is rung up against = the cashier's assigned location. */
  async resolveBranchId(userId: string): Promise<string> {
    const user = await this.db.user.findFirst({ where: { id: userId }, select: { locationId: true } });
    if (!user?.locationId) {
      throw new BadRequestException(
        'You are not assigned to a branch — ask an owner/manager to assign you to one',
      );
    }
    return user.locationId;
  }

  /** Return goods to the branch that sold them (void/refund). Legacy sales with
   *  no recorded branch only restore the product total. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async restoreBranchStock(tx: any, branchId: string | null, productId: string, qty: number): Promise<void> {
    if (!branchId) return;
    const row = await tx.branchStock.findFirst({ where: { locationId: branchId, productId } });
    if (row) {
      await tx.branchStock.update({ where: { id: row.id }, data: { qty: { increment: qty } } });
    } else {
      await tx.branchStock.create({
        data: { locationId: branchId, productId, qty } as Prisma.BranchStockUncheckedCreateInput,
      });
    }
  }

  listTransactions(take = 50) {
    return this.db.transaction.findMany({
      include: { lineItems: true, payments: true },
      orderBy: { createdAt: 'desc' },
      take: Math.min(take, 200),
    });
  }

  async getTransaction(id: string) {
    const transaction = await this.db.transaction.findUnique({
      where: { id },
      include: {
        lineItems: { include: { product: { select: { sku: true, name: true } } } },
        payments: true,
        refunds: true,
        customer: true,
      },
    });
    if (!transaction) throw new NotFoundException('Transaction not found');
    return transaction;
  }

  /**
   * Safe, non-financial edit of a completed sale: (re)attach or detach the
   * customer. Items, totals and payments stay immutable — money/stock
   * corrections go through void/refund.
   */
  async updateTransaction(id: string, customerId: string | null) {
    const before = await this.getTransaction(id);
    if (customerId) {
      const customer = await this.db.customer.findFirst({ where: { id: customerId } });
      if (!customer) throw new NotFoundException('Customer not found');
    }
    const updated = await this.db.transaction.update({
      where: { id },
      data: { customerId },
      include: {
        lineItems: { include: { product: { select: { sku: true, name: true } } } },
        payments: true,
        customer: true,
      },
    });
    this.tenantContext.setAuditSnapshot({
      entityId: id,
      before: { customerId: before.customerId },
      after: { customerId: updated.customerId },
    });
    return updated;
  }

  /**
   * Void: append-only reversal of a completed sale. The original record is
   * never deleted — its status flips to VOIDED, stock is restored with
   * inventory log entries, and the AuditLogInterceptor stores the snapshots.
   */
  async voidTransaction(id: string, dto: VoidDto, user: AuthUser) {
    const tenantId = this.tenantContext.requireTenantId();
    const original = await this.getTransaction(id);

    if (original.status !== TransactionStatus.COMPLETED) {
      throw new BadRequestException(`Only COMPLETED transactions can be voided (is ${original.status})`);
    }

    const voided = await this.db.$transaction(async (tx) => {
      for (const line of original.lineItems) {
        await tx.product.update({
          where: { id: line.productId },
          data: { stockQty: { increment: line.qty } },
        });
        await this.restoreBranchStock(tx, original.branchId, line.productId, line.qty);
      }
      await tx.inventoryLog.createMany({
        data: original.lineItems.map((line) => ({
          tenantId,
          productId: line.productId,
          changeQty: line.qty,
          reason: InventoryReason.ADJUSTMENT,
          employeeId: user.userId,
          locationId: original.branchId,
          note: `Void of transaction ${id}: ${dto.reason}`,
        })),
      });
      return tx.transaction.update({
        where: { id },
        data: {
          status: TransactionStatus.VOIDED,
          paymentStatus:
            original.paymentStatus === PaymentStatus.PAID
              ? PaymentStatus.REFUNDED
              : original.paymentStatus,
        },
        include: { lineItems: true, payments: true },
      });
    });

    this.tenantContext.setAuditSnapshot({
      entityId: id,
      before: { status: original.status, paymentStatus: original.paymentStatus },
      after: { status: voided.status, paymentStatus: voided.paymentStatus, reason: dto.reason },
    });
    return voided;
  }

  /**
   * Refund: append-only partial/full reversal. Writes an immutable Refund
   * record with the exact refunded snapshot amounts, restocks the goods, and
   * marks the transaction REFUNDED / PARTIALLY_REFUNDED.
   */
  async refundTransaction(id: string, dto: RefundDto, user: AuthUser) {
    const tenantId = this.tenantContext.requireTenantId();
    const original = await this.getTransaction(id);

    if (
      original.status !== TransactionStatus.COMPLETED &&
      original.status !== TransactionStatus.PARTIALLY_REFUNDED
    ) {
      throw new BadRequestException(`Transaction in status ${original.status} cannot be refunded`);
    }

    const lineById = new Map(original.lineItems.map((line) => [line.id, line]));

    // Quantities already refunded in previous partial refunds.
    const previouslyRefunded = new Map<string, number>();
    for (const refund of original.refunds) {
      for (const item of refund.refundedItems as { lineItemId: string; qty: number }[]) {
        previouslyRefunded.set(
          item.lineItemId,
          (previouslyRefunded.get(item.lineItemId) ?? 0) + item.qty,
        );
      }
    }

    let refundAmount = new Prisma.Decimal(0);
    const refundedItems: { lineItemId: string; productId: string; qty: number; amount: string }[] = [];

    for (const item of dto.items) {
      const line = lineById.get(item.lineItemId);
      if (!line) {
        throw new BadRequestException(`Line item ${item.lineItemId} does not belong to transaction ${id}`);
      }
      const alreadyRefunded = previouslyRefunded.get(item.lineItemId) ?? 0;
      if (item.qty + alreadyRefunded > line.qty) {
        throw new BadRequestException(
          `Cannot refund ${item.qty} of line ${item.lineItemId}: sold ${line.qty}, already refunded ${alreadyRefunded}`,
        );
      }
      // Refund value derives from the immutable snapshots — never live prices.
      const perUnitNet = money(line.lineTotal).div(line.qty);
      const amount = money(perUnitNet.mul(item.qty));
      refundAmount = refundAmount.plus(amount);
      refundedItems.push({
        lineItemId: item.lineItemId,
        productId: line.productId,
        qty: item.qty,
        amount: amount.toFixed(2),
      });
    }
    refundAmount = money(refundAmount);

    const totalQtySold = original.lineItems.reduce((sum, line) => sum + line.qty, 0);
    const totalQtyRefunded =
      [...previouslyRefunded.values()].reduce((a, b) => a + b, 0) +
      dto.items.reduce((sum, item) => sum + item.qty, 0);
    const fullyRefunded = totalQtyRefunded >= totalQtySold;

    const result = await this.db.$transaction(async (tx) => {
      for (const item of refundedItems) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stockQty: { increment: item.qty } },
        });
        await this.restoreBranchStock(tx, original.branchId, item.productId, item.qty);
      }
      await tx.inventoryLog.createMany({
        data: refundedItems.map((item) => ({
          tenantId,
          productId: item.productId,
          changeQty: item.qty,
          reason: InventoryReason.REFUND,
          employeeId: user.userId,
          locationId: original.branchId,
          note: `Refund on transaction ${id}: ${dto.reason}`,
        })),
      });
      const refund = await tx.refund.create({
        data: {
          tenantId,
          transactionId: id,
          employeeId: user.userId,
          amount: refundAmount,
          reason: dto.reason,
          refundedItems: refundedItems as unknown as Prisma.InputJsonValue,
        },
      });
      const updated = await tx.transaction.update({
        where: { id },
        data: {
          status: fullyRefunded
            ? TransactionStatus.REFUNDED
            : TransactionStatus.PARTIALLY_REFUNDED,
          paymentStatus: fullyRefunded ? PaymentStatus.REFUNDED : original.paymentStatus,
        },
        include: { lineItems: true, payments: true, refunds: true },
      });
      return { refund, transaction: updated };
    });

    this.tenantContext.setAuditSnapshot({
      entityId: id,
      before: { status: original.status },
      after: {
        status: result.transaction.status,
        refundId: result.refund.id,
        refundAmount: refundAmount.toFixed(2),
        refundedItems,
      },
    });
    return result;
  }
}
