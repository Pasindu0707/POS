import { create } from 'zustand';

export type SyncPhase = 'IDLE' | 'SYNCING' | 'ERROR' | 'OFFLINE';

export interface SyncDiagnostics {
  phase: SyncPhase;
  pendingCount: number;
  rejectedCount: number;
  unacknowledgedAlerts: number;
  lastSyncAt: number | null;
  lastError: string | null;
  /** Aggregate counters parsed from the most recent /sync/flush report. */
  lastReport: { processed: number; skipped: number; rejected: number; stockConflict: boolean } | null;
  setPhase: (phase: SyncPhase) => void;
  setQueueStats: (pendingCount: number, rejectedCount: number, unacknowledgedAlerts: number) => void;
  recordFlush: (report: {
    processed: number;
    skipped: number;
    rejected: number;
    stockConflict: boolean;
  }) => void;
  recordError: (message: string) => void;
}

export const useSyncStore = create<SyncDiagnostics>((set) => ({
  phase: 'IDLE',
  pendingCount: 0,
  rejectedCount: 0,
  unacknowledgedAlerts: 0,
  lastSyncAt: null,
  lastError: null,
  lastReport: null,

  setPhase: (phase) => set({ phase }),
  setQueueStats: (pendingCount, rejectedCount, unacknowledgedAlerts) =>
    set({ pendingCount, rejectedCount, unacknowledgedAlerts }),
  recordFlush: (report) =>
    set({ lastReport: report, lastSyncAt: Date.now(), lastError: null, phase: 'IDLE' }),
  recordError: (message) => set({ lastError: message, phase: 'ERROR' }),
}));
