import { db } from '../db/pos-database';
import { uuidv4 } from '../lib/uuid';
import { useAuthStore } from '../stores/auth.store';
import { useNetworkStore } from '../stores/network.store';
import { useSyncStore } from '../stores/sync.store';
import type {
  OfflineTransactionPayload,
  SyncFlushPayload,
  SyncQueueRow,
  SyncReport,
} from '../types';
import { api, apiErrorMessage } from './api';

const BATCH_SIZE = 100; // backend caps SyncFlushDto at 500
const MAX_RETRIES = 8;
const POLL_INTERVAL_MS = 30_000;

/**
 * Background synchronization engine.
 *
 * Lifecycle: startSyncWorker() subscribes to useNetworkStore — the moment the
 * terminal regains connectivity it drains the sync_queue in chronological
 * (created_at) order, batched through POST /sync/flush. A safety interval
 * also re-attempts periodically while online.
 *
 * Report handling (backend SyncReportDto):
 *   processed → mark local transaction synced=1, purge queue row;
 *               stockConflict=true additionally raises a CRITICAL audit alert.
 *   skipped   → server already has it (idempotent replay) — same finalization.
 *   rejected  → queue row parked as REJECTED + WARNING alert for managers.
 */
export class SyncWorker {
  private timer: ReturnType<typeof setInterval> | null = null;
  private unsubscribe: (() => void) | null = null;
  private flushing = false;

  start(): void {
    if (this.unsubscribe) return;
    this.unsubscribe = useNetworkStore.subscribe((state, prev) => {
      if (state.online && !prev.online) {
        void this.flush();
      }
      if (!state.online) {
        useSyncStore.getState().setPhase('OFFLINE');
      }
    });
    this.timer = setInterval(() => {
      if (useNetworkStore.getState().online) void this.flush();
    }, POLL_INTERVAL_MS);
    void this.refreshQueueStats();
    if (useNetworkStore.getState().online) void this.flush();
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Drain every pending queue row. Concurrency-guarded; safe to call eagerly. */
  async flush(): Promise<void> {
    if (this.flushing) return;
    if (!useNetworkStore.getState().online) return;
    if (!useAuthStore.getState().accessToken) return;

    this.flushing = true;
    const sync = useSyncStore.getState();
    try {
      sync.setPhase('SYNCING');
      // Chronological order: stock movements must replay in the order the
      // sales physically happened (backend applies Last-Write-Wins by
      // clientCreatedAt, but we keep the queue honest regardless).
      const pending = await db.sync_queue
        .where('status')
        .equals('PENDING')
        .sortBy('created_at');

      for (let offset = 0; offset < pending.length; offset += BATCH_SIZE) {
        const batch = pending.slice(offset, offset + BATCH_SIZE);
        await this.flushBatch(batch);
      }
      useSyncStore.getState().setPhase('IDLE');
    } catch (error) {
      useSyncStore.getState().recordError(apiErrorMessage(error));
      await this.bumpRetries(error);
    } finally {
      this.flushing = false;
      await this.refreshQueueStats();
    }
  }

  private async flushBatch(batch: SyncQueueRow[]): Promise<void> {
    if (batch.length === 0) return;
    const rowByTransactionId = new Map<string, SyncQueueRow>();
    const transactions: OfflineTransactionPayload[] = [];

    for (const row of batch) {
      const payload = JSON.parse(row.payload) as OfflineTransactionPayload;
      rowByTransactionId.set(payload.id, row);
      transactions.push(payload);
    }

    const body: SyncFlushPayload = { transactions };
    const { data: report } = await api.post<SyncReport>('/sync/flush', body);

    let stockConflict = false;

    for (const item of report.processed) {
      await this.finalize(item.id, rowByTransactionId.get(item.id));
      if (item.stockConflict) {
        stockConflict = true;
        await this.raiseAlert(
          item.id,
          'CRITICAL',
          `Stock conflict: offline sale ${item.id.slice(0, 8)}… drove inventory negative. Manual variance review required.`,
        );
      }
    }

    for (const item of report.skipped) {
      // Already on the server (idempotent replay / duplicate) — finalize locally.
      await this.finalize(item.id, rowByTransactionId.get(item.id));
    }

    for (const item of report.rejected) {
      const row = rowByTransactionId.get(item.id);
      if (row) {
        await db.sync_queue.update(row.id, {
          status: 'REJECTED',
          retry_count: row.retry_count + 1,
        });
      }
      await this.raiseAlert(
        item.id,
        'WARNING',
        `Sync rejected for ${item.id.slice(0, 8)}…: ${item.reason ?? 'unknown reason'}`,
      );
    }

    useSyncStore.getState().recordFlush({
      processed: report.processed.length,
      skipped: report.skipped.length,
      rejected: report.rejected.length,
      stockConflict,
    });
  }

  private async finalize(transactionId: string, row: SyncQueueRow | undefined): Promise<void> {
    await db.transaction('rw', [db.local_transactions, db.sync_queue], async () => {
      await db.local_transactions.update(transactionId, { synced: 1 });
      if (row) await db.sync_queue.delete(row.id);
    });
  }

  private async raiseAlert(
    transactionId: string,
    severity: 'WARNING' | 'CRITICAL',
    message: string,
  ): Promise<void> {
    await db.sync_alerts.add({
      id: uuidv4(),
      transaction_id: transactionId,
      severity,
      message,
      created_at: new Date().toISOString(),
      acknowledged: 0,
    });
  }

  /** Network-level failure: count the attempt; park rows that exceeded the cap. */
  private async bumpRetries(error: unknown): Promise<void> {
    void error;
    const pending = await db.sync_queue.where('status').equals('PENDING').toArray();
    for (const row of pending) {
      const retryCount = row.retry_count + 1;
      if (retryCount >= MAX_RETRIES) {
        await db.sync_queue.update(row.id, { status: 'REJECTED', retry_count: retryCount });
        await this.raiseAlert(
          row.id,
          'WARNING',
          `Sync job exceeded ${MAX_RETRIES} retries and was parked for manual review.`,
        );
      } else {
        await db.sync_queue.update(row.id, { retry_count: retryCount });
      }
    }
  }

  async refreshQueueStats(): Promise<void> {
    const [pendingCount, rejectedCount, unacknowledged] = await Promise.all([
      db.sync_queue.where('status').equals('PENDING').count(),
      db.sync_queue.where('status').equals('REJECTED').count(),
      db.sync_alerts.where('acknowledged').equals(0).count(),
    ]);
    useSyncStore.getState().setQueueStats(pendingCount, rejectedCount, unacknowledged);
  }

  /** Manager action from the audit screen: requeue a rejected job (caller flushes). */
  async requeue(queueRowId: string): Promise<void> {
    await db.sync_queue.update(queueRowId, { status: 'PENDING', retry_count: 0 });
    await this.refreshQueueStats();
  }
}

export const syncWorker = new SyncWorker();
