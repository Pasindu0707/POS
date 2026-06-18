import { useEffect, useRef } from 'react';
import { db } from '../db/pos-database';
import { useCartStore } from '../stores/cart.store';

export interface BarcodeScannerOptions {
  /** Max ms between keystrokes for the stream to count as a scanner burst. */
  maxKeyIntervalMs?: number;
  /** Minimum characters before a burst is treated as a barcode. */
  minLength?: number;
  /** Called after a SKU resolves to a product and lands in the cart. */
  onScan?: (sku: string, matched: boolean) => void;
  enabled?: boolean;
}

interface BurstState {
  buffer: string;
  lastKeyAt: number;
  /** Becomes true once the inter-key cadence proves this is a wedge stream. */
  scannerLikely: boolean;
}

const PRINTABLE = /^[\x20-\x7e]$/;

/**
 * Global keyboard-wedge interceptor.
 *
 * USB/Bluetooth barcode scanners type the code as an ultra-fast keystroke
 * burst (sub-30ms intervals) terminated by Enter. The hook watches the window
 * in the capture phase, accumulates printable characters, and:
 *  - resets the buffer whenever a human-speed gap appears,
 *  - once ≥2 consecutive sub-threshold intervals are observed, flags the
 *    stream as a scan and suppresses further keys (preventDefault +
 *    stopPropagation) so the digits never leak into a focused form input,
 *  - on the terminating Enter, resolves the SKU against the local Dexie
 *    product index and pushes the product straight into the cart store.
 */
export function useBarcodeScanner(options: BarcodeScannerOptions = {}): void {
  const { maxKeyIntervalMs = 30, minLength = 4, onScan, enabled = true } = options;
  const burst = useRef<BurstState>({ buffer: '', lastKeyAt: 0, scannerLikely: false });
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    const state = burst.current;
    const reset = (): void => {
      state.buffer = '';
      state.scannerLikely = false;
    };

    const resolveSku = async (sku: string): Promise<void> => {
      const product = await db.products.where('sku').equals(sku).first();
      if (product && product.is_active === 1) {
        useCartStore.getState().addProduct(product);
        onScanRef.current?.(sku, true);
      } else {
        onScanRef.current?.(sku, false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      const now = performance.now();
      const delta = now - state.lastKeyAt;
      state.lastKeyAt = now;

      if (event.key === 'Enter') {
        if (state.scannerLikely && state.buffer.length >= minLength && delta <= maxKeyIntervalMs) {
          event.preventDefault();
          event.stopPropagation();
          const sku = state.buffer;
          reset();
          void resolveSku(sku);
          return;
        }
        reset();
        return;
      }

      if (event.key.length !== 1 || !PRINTABLE.test(event.key) || event.ctrlKey || event.metaKey || event.altKey) {
        reset();
        return;
      }

      if (state.buffer.length === 0 || delta > maxKeyIntervalMs) {
        // Human-speed gap → start a fresh candidate buffer with this key.
        state.buffer = event.key;
        state.scannerLikely = false;
        return;
      }

      state.buffer += event.key;
      // Two consecutive fast intervals = scanner cadence confirmed.
      if (state.buffer.length >= 3) {
        state.scannerLikely = true;
      }
      if (state.scannerLikely) {
        // Keep scan characters out of whatever input happens to be focused.
        event.preventDefault();
        event.stopPropagation();
      }
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      reset();
    };
  }, [enabled, maxKeyIntervalMs, minLength]);
}
