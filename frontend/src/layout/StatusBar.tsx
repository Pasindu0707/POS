import { useEffect } from 'react';
import { Satellite, Clock, CreditCard, TriangleAlert, Wifi, WifiOff, Download } from 'lucide-react';
import { syncWorker } from '../services/sync-worker';
import { useNetworkStore } from '../stores/network.store';
import { useSyncStore } from '../stores/sync.store';

/**
 * Bottom diagnostics bar (ported from the old AppLayout footer): shift,
 * terminal/payment health, network, and the live sync-queue state.
 */
export function StatusBar({ hydrating }: { hydrating: boolean }): React.ReactElement {
  const online = useNetworkStore((s) => s.online);
  const sync = useSyncStore();
  // Shift state is server-authoritative; the badge mirrors the clock-in stamp
  // the Employees screen records for this terminal session.
  const shiftClockIn = sessionStorage.getItem('pos-shift-clock-in');

  useEffect(() => {
    void syncWorker.refreshQueueStats();
  }, [sync.lastSyncAt]);

  return (
    <footer
      className="flex items-center gap-3 px-4 py-2 text-xs"
      style={{ borderTop: '1px solid var(--surface-border)', backgroundColor: 'var(--surface-card)' }}
    >
      <span className={`badge ${online ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
        {online ? <Wifi size={13} /> : <WifiOff size={13} />}
        {online ? 'ONLINE' : 'OFFLINE — sales queue locally'}
      </span>

      <span className={`badge ${shiftClockIn ? 'bg-primary/15 text-primary' : 'bg-hover text-muted'}`}>
        <Clock size={13} />
        {shiftClockIn ? `Shift since ${new Date(shiftClockIn).toLocaleTimeString()}` : 'No active shift'}
      </span>

      <span className={`badge ${online ? 'bg-primary/15 text-primary' : 'bg-hover text-muted'}`}>
        <CreditCard size={13} />
        Stripe Terminal {online ? 'reachable' : 'unavailable offline'}
      </span>

      <span className="flex-1" />

      {hydrating && (
        <span className="badge bg-hover text-muted">
          <Download size={13} /> syncing catalog…
        </span>
      )}

      <span
        className={`badge ${
          sync.phase === 'SYNCING' || sync.pendingCount > 0
            ? 'bg-warning-soft text-warning'
            : 'bg-success-soft text-success'
        }`}
        title={sync.lastError ?? undefined}
      >
        <Satellite size={13} />
        {sync.phase === 'SYNCING' ? 'Flushing…' : `${sync.pendingCount} queued`}
        {sync.rejectedCount > 0 && ` · ${sync.rejectedCount} rejected`}
      </span>

      {sync.unacknowledgedAlerts > 0 && (
        <span className="badge bg-danger-soft text-danger">
          <TriangleAlert size={13} /> {sync.unacknowledgedAlerts} alerts
        </span>
      )}

      {sync.lastSyncAt && (
        <span style={{ color: 'var(--text-faint)' }}>last sync {new Date(sync.lastSyncAt).toLocaleTimeString()}</span>
      )}
    </footer>
  );
}
