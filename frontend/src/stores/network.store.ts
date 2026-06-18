import { create } from 'zustand';

export interface NetworkState {
  online: boolean;
  /** Timestamp (ms) of the most recent connectivity change. */
  lastChangeAt: number;
  /** True once the browser listeners are attached. */
  watching: boolean;
  setOnline: (online: boolean) => void;
  /** Attach window online/offline listeners exactly once. Returns a detach fn. */
  startWatching: () => () => void;
}

export const useNetworkStore = create<NetworkState>((set, get) => ({
  online: typeof navigator !== 'undefined' ? navigator.onLine : true,
  lastChangeAt: Date.now(),
  watching: false,

  setOnline: (online) => {
    if (get().online !== online) {
      set({ online, lastChangeAt: Date.now() });
    }
  },

  startWatching: () => {
    if (get().watching) return () => undefined;
    const handleOnline = (): void => get().setOnline(true);
    const handleOffline = (): void => get().setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    set({ watching: true, online: navigator.onLine });
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      set({ watching: false });
    };
  },
}));
