import { HttpException, Inject, Injectable, Logger } from '@nestjs/common';
import { TransactionSource } from '@prisma/client';
import { TENANT_PRISMA, TenantPrismaClient } from '../../prisma/tenant-prisma.provider';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import { CheckoutEngine } from '../sales/checkout.engine';
import { OfflineTransactionDto, SyncFlushDto, SyncReportDto } from './dto/sync.dto';

/**
 * Idempotent batch ingestion for offline-generated sales.
 *
 * Guarantees:
 *  - A client UUID (or idempotency key) that already exists is SKIPPED, never
 *    double-processed.
 *  - New records are applied in Last-Write-Wins order: the batch is sorted by
 *    clientCreatedAt so stock movements replay in the order the sales
 *    physically happened.
 *  - Offline sales are never rejected for insufficient stock (the goods left
 *    the store while offline); the resulting negative stock is reported as a
 *    stockConflict for manual reconciliation.
 *  - Each record runs in its own ACID transaction, so one bad record cannot
 *    poison the rest of the batch.
 */
@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    @Inject(TENANT_PRISMA) private readonly db: TenantPrismaClient,
    private readonly engine: CheckoutEngine,
  ) {}

  async flush(dto: SyncFlushDto, user: AuthUser): Promise<SyncReportDto> {
    const report: SyncReportDto = { processed: [], skipped: [], rejected: [] };

    // The branch = the syncing user's assigned location (the terminal's branch).
    const branchUser = await this.db.user.findFirst({
      where: { id: user.userId },
      select: { locationId: true },
    });
    const branchId = branchUser?.locationId ?? null;

    const ordered = [...dto.transactions].sort(
      (a, b) => new Date(a.clientCreatedAt).getTime() - new Date(b.clientCreatedAt).getTime(),
    );

    // Detect duplicates inside the batch itself.
    const seen = new Set<string>();

    for (const record of ordered) {
      if (seen.has(record.id)) {
        report.skipped.push({ id: record.id, reason: 'Duplicate id within batch' });
        continue;
      }
      seen.add(record.id);

      if (!branchId) {
        report.rejected.push({ id: record.id, reason: 'Syncing user is not assigned to a branch' });
        continue;
      }

      try {
        const result = await this.processRecord(record, user, branchId);
        if (result.replayed) {
          report.skipped.push({ id: record.id, reason: 'Already synced (idempotent replay)' });
        } else {
          report.processed.push({
            id: record.id,
            stockConflict: result.stockConflicts.length > 0 || undefined,
          });
        }
      } catch (err) {
        const reason =
          err instanceof HttpException ? (err.getResponse() as { message?: string }).message ?? err.message : (err as Error).message;
        this.logger.warn(`Sync record ${record.id} rejected: ${reason}`);
        report.rejected.push({ id: record.id, reason: String(reason) });
      }
    }

    return report;
  }

  private processRecord(record: OfflineTransactionDto, user: AuthUser, branchId: string) {
    return this.engine.execute({
      transactionId: record.id,
      employeeId: user.userId,
      customerId: record.customerId,
      branchId,
      items: record.items,
      // Offline sales are cash-only; the single tender takes the full total.
      payments: [{ method: record.payment.method, cashReceived: record.payment.cashReceived }],
      idempotencyKey: record.idempotencyKey,
      source: TransactionSource.OFFLINE_SYNC,
      clientCreatedAt: new Date(record.clientCreatedAt),
      allowNegativeStock: true,
    });
  }
}
