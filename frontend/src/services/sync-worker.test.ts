import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLocalData, db } from '../db/pos-database';
import { uuidv4 } from '../lib/uuid';
import { useAuthStore } from '../stores/auth.store';
import { useNetworkStore } from '../stores/network.store';
import { useSyncStore } from '../stores/sync.store';
import type { OfflineTransactionPayload, SyncReport } from '../types';
import { api } from './api';
import { SyncWorker } from './sync-worker';

function seedAuth(): void {
  useAuthStore.setState({
    accessToken: 'token',
    refreshToken: 'refresh',
    user: {
      id: 'emp-1',
      email: 'cashier@demo.com',
      fullName: 'Cash Ier',
      role: 'CASHIER',
      tenantId: 'tenant-1',
    },
    pendingTenantId: 'tenant-1',
  });
}

async function seedQueuedSale(transactionId: string, createdAt: string): Promise<void> {
  await db.local_transactions.add({
    id: transactionId,
    employee_id: 'emp-1',
    customer_id: null,
    subtotal: 7,
    tax_total: 0.56,
    discount_total: 0,
    total: 7.56,
    status: 'COMPLETED',
    payment_status: 'PAID',
    payment_method: 'CASH',
    cash_received: 10,
    change_given: 2.44,
    idempotency_key: `key-${transactionId}`,
    created_at: createdAt,
    synced: 0,
    tenant_id: 'tenant-1',
  });
  const payload: OfflineTransactionPayload = {
    id: transactionId,
    clientCreatedAt: createdAt,
    idempotencyKey: `key-${transactionId}`,
    items: [{ productId: uuidv4(), qty: 2, unitPriceSnapshot: 3.5, taxRateSnapshot: 0.08, discount: 0 }],
    payment: { method: 'CASH', cashReceived: 10 },
  };
  await db.sync_queue.add({
    id: uuidv4(),
    payload_type: 'TRANSACTION',
    payload: JSON.stringify(payload),
    status: 'PENDING',
    retry_count: 0,
    created_at: createdAt,
  });
}

describe('SyncWorker — /sync/flush batch ingestion', () => {
  beforeEach(async () => {
    await db.open();
    await clearLocalData();
    seedAuth();
    useNetworkStore.setState({ online: true });
    useSyncStore.setState({ phase: 'IDLE', lastReport: null, lastError: null });
    vi.restoreAllMocks();
  });

  it('flushes pending jobs chronologically and finalizes processed rows', async () => {
    const txOld = uuidv4();
    const txNew = uuidv4();
    await seedQueuedSale(txNew, '2026-06-12T10:00:00.000Z');
    await seedQueuedSale(txOld, '2026-06-12T09:00:00.000Z');

    const post = vi.spyOn(api, 'post').mockImplementation(async (_url, body) => {
      const { transactions } = body as { transactions: OfflineTransactionPayload[] };
      // chronological order assertion
      expect(transactions.map((t) => t.id)).toEqual([txOld, txNew]);
      const report: SyncReport = {
        processed: transactions.map((t) => ({ id: t.id })),
        skipped: [],
        rejected: [],
      };
      return { data: report };
    });

    const worker = new SyncWorker();
    await worker.flush();

    expect(post).toHaveBeenCalledWith('/sync/flush', expect.anything());
    expect(await db.sync_queue.count()).toBe(0);
    const synced = await db.local_transactions.where('synced').equals(1).count();
    expect(synced).toBe(2);
    expect(useSyncStore.getState().lastReport).toEqual({
      processed: 2,
      skipped: 0,
      rejected: 0,
      stockConflict: false,
    });
  });

  it('treats skipped (idempotent replay) as finalized', async () => {
    const tx = uuidv4();
    await seedQueuedSale(tx, '2026-06-12T09:00:00.000Z');
    vi.spyOn(api, 'post').mockResolvedValue({
      data: { processed: [], skipped: [{ id: tx, reason: 'Already synced' }], rejected: [] },
    });

    const worker = new SyncWorker();
    await worker.flush();

    expect(await db.sync_queue.count()).toBe(0);
    expect((await db.local_transactions.get(tx))?.synced).toBe(1);
  });

  it('raises a CRITICAL audit alert on stockConflict', async () => {
    const tx = uuidv4();
    await seedQueuedSale(tx, '2026-06-12T09:00:00.000Z');
    vi.spyOn(api, 'post').mockResolvedValue({
      data: { processed: [{ id: tx, stockConflict: true }], skipped: [], rejected: [] },
    });

    const worker = new SyncWorker();
    await worker.flush();

    const alerts = await db.sync_alerts.toArray();
    expect(alerts).toHaveLength(1);
    expect(alerts[0].severity).toBe('CRITICAL');
    expect(alerts[0].transaction_id).toBe(tx);
    expect(useSyncStore.getState().lastReport?.stockConflict).toBe(true);
  });

  it('parks rejected jobs with a WARNING alert instead of purging them', async () => {
    const tx = uuidv4();
    await seedQueuedSale(tx, '2026-06-12T09:00:00.000Z');
    vi.spyOn(api, 'post').mockResolvedValue({
      data: { processed: [], skipped: [], rejected: [{ id: tx, reason: 'Product not found' }] },
    });

    const worker = new SyncWorker();
    await worker.flush();

    const [job] = await db.sync_queue.toArray();
    expect(job.status).toBe('REJECTED');
    expect(job.retry_count).toBe(1);
    expect((await db.local_transactions.get(tx))?.synced).toBe(0);
    const alerts = await db.sync_alerts.toArray();
    expect(alerts[0].severity).toBe('WARNING');
  });

  it('does nothing while offline', async () => {
    useNetworkStore.setState({ online: false });
    await seedQueuedSale(uuidv4(), '2026-06-12T09:00:00.000Z');
    const post = vi.spyOn(api, 'post');

    const worker = new SyncWorker();
    await worker.flush();

    expect(post).not.toHaveBeenCalled();
    expect(await db.sync_queue.count()).toBe(1);
  });

  it('increments retry_count on network failure and parks after the cap', async () => {
    const tx = uuidv4();
    await seedQueuedSale(tx, '2026-06-12T09:00:00.000Z');
    vi.spyOn(api, 'post').mockRejectedValue(new Error('ECONNREFUSED'));

    const worker = new SyncWorker();
    for (let i = 0; i < 8; i += 1) {
      await worker.flush();
    }

    const [job] = await db.sync_queue.toArray();
    expect(job.status).toBe('REJECTED');
    expect(job.retry_count).toBeGreaterThanOrEqual(8);
    expect(useSyncStore.getState().lastError).toContain('ECONNREFUSED');
  });

  it('requeue() restores a parked job to PENDING', async () => {
    const tx = uuidv4();
    await seedQueuedSale(tx, '2026-06-12T09:00:00.000Z');
    vi.spyOn(api, 'post').mockResolvedValue({
      data: { processed: [], skipped: [], rejected: [{ id: tx, reason: 'boom' }] },
    });
    const worker = new SyncWorker();
    await worker.flush();

    const [parked] = await db.sync_queue.toArray();
    expect(parked.status).toBe('REJECTED');

    vi.spyOn(api, 'post').mockResolvedValue({
      data: { processed: [{ id: tx }], skipped: [], rejected: [] },
    });
    await worker.requeue(parked.id);
    await worker.flush();
    expect(await db.sync_queue.count()).toBe(0);
  });
});
