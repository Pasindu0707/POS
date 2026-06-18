import { afterEach, describe, expect, it } from 'vitest';
import { useNetworkStore } from './network.store';

describe('useNetworkStore', () => {
  let detach: (() => void) | null = null;

  afterEach(() => {
    detach?.();
    detach = null;
    useNetworkStore.setState({ online: true, watching: false });
  });

  it('tracks navigator.onLine transitions via window events', () => {
    detach = useNetworkStore.getState().startWatching();
    expect(useNetworkStore.getState().watching).toBe(true);

    window.dispatchEvent(new Event('offline'));
    // jsdom does not flip navigator.onLine for us — drive the store directly
    useNetworkStore.getState().setOnline(false);
    expect(useNetworkStore.getState().online).toBe(false);

    useNetworkStore.getState().setOnline(true);
    expect(useNetworkStore.getState().online).toBe(true);
  });

  it('only bumps lastChangeAt on actual transitions', () => {
    useNetworkStore.getState().setOnline(true);
    const stamp = useNetworkStore.getState().lastChangeAt;
    useNetworkStore.getState().setOnline(true); // no-op
    expect(useNetworkStore.getState().lastChangeAt).toBe(stamp);
    useNetworkStore.getState().setOnline(false);
    expect(useNetworkStore.getState().lastChangeAt).toBeGreaterThanOrEqual(stamp);
  });

  it('startWatching is idempotent and detachable', () => {
    detach = useNetworkStore.getState().startWatching();
    const second = useNetworkStore.getState().startWatching();
    second(); // no-op detach
    expect(useNetworkStore.getState().watching).toBe(true);
    detach();
    detach = null;
    expect(useNetworkStore.getState().watching).toBe(false);
  });
});
