import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/pos-database';
import { formatMoney } from '../lib/money';
import { syncWorker } from '../services/sync-worker';
import { useNetworkStore } from '../stores/network.store';
import { useSyncStore } from '../stores/sync.store';
import type { SyncAlertRow, SyncQueueRow } from '../types';

/**
 * Terminal audit logging layout (Phase 5). Surfaces the sync queue, parked
 * (rejected) jobs, and the stock-conflict / rejection alert trace so a store
 * manager can manually evaluate variances and requeue jobs.
 */
export function SyncAudit(): React.ReactElement {
  const online = useNetworkStore((s) => s.online);
  const sync = useSyncStore();

  const queue = useLiveQuery(() => db.sync_queue.orderBy('created_at').toArray(), []) ?? [];
  const alerts =
    useLiveQuery(() => db.sync_alerts.orderBy('created_at').reverse().toArray(), []) ?? [];

  const pending = queue.filter((row) => row.status === 'PENDING');
  const rejected = queue.filter((row) => row.status === 'REJECTED');

  return (
    <div className="space-y-6 p-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Sync audit</h1>
          <p className="text-sm text-faint">Offline queue health & variance trace</p>
        </div>
        <button
          type="button"
          className="btn-primary"
          disabled={!online || sync.phase === 'SYNCING'}
          onClick={() => void syncWorker.flush()}
        >
          🛰 {sync.phase === 'SYNCING' ? 'Flushing…' : 'Flush now'}
        </button>
      </header>

      <section className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <Stat label="Connectivity" value={online ? 'Online' : 'Offline'} tone={online ? 'good' : 'bad'} />
        <Stat label="Pending" value={String(pending.length)} tone={pending.length > 0 ? 'warn' : 'good'} />
        <Stat label="Rejected" value={String(rejected.length)} tone={rejected.length > 0 ? 'bad' : 'good'} />
        <Stat label="Open alerts" value={String(sync.unacknowledgedAlerts)} tone={sync.unacknowledgedAlerts > 0 ? 'warn' : 'good'} />
        <Stat
          label="Last flush"
          value={sync.lastSyncAt ? new Date(sync.lastSyncAt).toLocaleTimeString() : '—'}
          tone="neutral"
        />
      </section>

      {sync.lastReport && (
        <p className="rounded-xl bg-card px-4 py-3 text-sm text-muted">
          Last batch: <b className="text-success">{sync.lastReport.processed} processed</b>,{' '}
          {sync.lastReport.skipped} skipped, <b className="text-danger">{sync.lastReport.rejected} rejected</b>
          {sync.lastReport.stockConflict && (
            <span className="ml-2 badge bg-danger-soft text-danger">stock conflict flagged</span>
          )}
        </p>
      )}

      <section className="card">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">Alert trace</h2>
          {alerts.some((a) => a.acknowledged === 0) && (
            <button
              type="button"
              className="btn-ghost !px-3 !py-1.5 text-xs"
              onClick={() => {
                void db.sync_alerts.toCollection().modify({ acknowledged: 1 }).then(() => syncWorker.refreshQueueStats());
              }}
            >
              Acknowledge all
            </button>
          )}
        </div>
        <ul className="space-y-2">
          {alerts.map((alert) => (
            <AlertRow key={alert.id} alert={alert} />
          ))}
          {alerts.length === 0 && <li className="text-sm text-faint">No alerts — everything reconciled cleanly.</li>}
        </ul>
      </section>

      {rejected.length > 0 && (
        <section className="card">
          <h2 className="mb-3 text-lg font-bold text-danger">Parked jobs ({rejected.length})</h2>
          <ul className="space-y-2">
            {rejected.map((row) => (
              <QueueRow key={row.id} row={row} requeueable online={online} />
            ))}
          </ul>
        </section>
      )}

      <section className="card">
        <h2 className="mb-3 text-lg font-bold">Pending queue ({pending.length})</h2>
        <ul className="space-y-2">
          {pending.map((row) => (
            <QueueRow key={row.id} row={row} online={online} />
          ))}
          {pending.length === 0 && <li className="text-sm text-faint">Queue empty — all offline sales are synced.</li>}
        </ul>
      </section>
    </div>
  );
}

function AlertRow({ alert }: { alert: SyncAlertRow }): React.ReactElement {
  const tone =
    alert.severity === 'CRITICAL'
      ? 'border-danger bg-danger-soft'
      : alert.severity === 'WARNING'
        ? 'border-warning bg-warning-soft'
        : 'border-line bg-ground';
  return (
    <li className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${tone} ${alert.acknowledged ? 'opacity-50' : ''}`}>
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <span className="badge bg-black/30">{alert.severity}</span>
          <span className="truncate">{alert.message}</span>
        </p>
        <p className="mt-0.5 text-xs text-faint">{new Date(alert.created_at).toLocaleString()}</p>
      </div>
      {alert.acknowledged === 0 && (
        <button
          type="button"
          className="btn-ghost !px-3 !py-1.5 text-xs"
          onClick={() => {
            void db.sync_alerts.update(alert.id, { acknowledged: 1 }).then(() => syncWorker.refreshQueueStats());
          }}
        >
          Ack
        </button>
      )}
    </li>
  );
}

function QueueRow({
  row,
  requeueable,
  online,
}: {
  row: SyncQueueRow;
  requeueable?: boolean;
  online: boolean;
}): React.ReactElement {
  const payload = JSON.parse(row.payload) as {
    id: string;
    clientCreatedAt: string;
    items: { qty: number }[];
    payment: { method: string; cashReceived?: number };
  };
  const units = payload.items.reduce((sum, item) => sum + item.qty, 0);

  return (
    <li className="flex items-center justify-between gap-3 rounded-xl bg-ground px-4 py-3">
      <div className="min-w-0">
        <p className="font-mono text-xs text-muted">{payload.id.slice(0, 8)}…</p>
        <p className="text-sm">
          {units} item(s) · {payload.payment.method}
          {payload.payment.cashReceived !== undefined && ` · ${formatMoney(payload.payment.cashReceived)} tendered`}
        </p>
        <p className="text-xs text-faint">
          {new Date(payload.clientCreatedAt).toLocaleString()} · retries {row.retry_count}
        </p>
      </div>
      {requeueable && (
        <button
          type="button"
          className="btn-primary !px-3 !py-1.5 text-xs"
          disabled={!online}
          onClick={() => void syncWorker.requeue(row.id).then(() => syncWorker.flush())}
        >
          Requeue
        </button>
      )}
    </li>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'good' | 'bad' | 'warn' | 'neutral';
}): React.ReactElement {
  const color =
    tone === 'good'
      ? 'text-success'
      : tone === 'bad'
        ? 'text-danger'
        : tone === 'warn'
          ? 'text-warning'
          : 'text-body';
  return (
    <div className="card">
      <p className="text-xs font-semibold uppercase tracking-wider text-faint">{label}</p>
      <p className={`mt-1 text-2xl font-black ${color}`}>{value}</p>
    </div>
  );
}
