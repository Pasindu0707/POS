import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLocalData, db } from '../db/pos-database';
import { useCartStore } from '../stores/cart.store';
import type { LocalProduct } from '../types';
import { useBarcodeScanner } from './useBarcodeScanner';

const product: LocalProduct = {
  id: '11111111-1111-4111-8111-111111111111',
  sku: '4006381333931',
  name: 'Scanned Widget',
  price: 9.99,
  tax_rate: 0.08,
  cost_price: 4,
  stock_qty: 50,
  low_stock_threshold: 5,
  is_active: 1,
  category_id: null,
  tenant_id: 'tenant-1',
  discount_type: null,
  discount_value: null,
  discount_name: null,
};

let clock = 0;

function pressKey(key: string, advanceMs: number): void {
  clock += advanceMs;
  vi.spyOn(performance, 'now').mockReturnValue(clock);
  window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

function typeStream(text: string, intervalMs: number): void {
  for (const ch of text) pressKey(ch, intervalMs);
  pressKey('Enter', intervalMs);
}

async function flushAsync(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('useBarcodeScanner — keyboard-wedge interceptor', () => {
  beforeEach(async () => {
    await db.open();
    await clearLocalData();
    await db.products.add(product);
    useCartStore.getState().clear();
    clock = 0;
    vi.restoreAllMocks();
  });

  it('adds the matched product to the cart on a sub-30ms burst', async () => {
    const onScan = vi.fn();
    const { unmount } = renderHook(() => useBarcodeScanner({ onScan }));

    typeStream(product.sku, 10); // scanner cadence
    await flushAsync();

    expect(onScan).toHaveBeenCalledWith(product.sku, true);
    expect(useCartStore.getState().lines).toHaveLength(1);
    expect(useCartStore.getState().lines[0].productId).toBe(product.id);
    unmount();
  });

  it('reports unmatched SKUs without touching the cart', async () => {
    const onScan = vi.fn();
    const { unmount } = renderHook(() => useBarcodeScanner({ onScan }));

    typeStream('0000000000000', 10);
    await flushAsync();

    expect(onScan).toHaveBeenCalledWith('0000000000000', false);
    expect(useCartStore.getState().lines).toHaveLength(0);
    unmount();
  });

  it('ignores human-speed typing (>30ms intervals)', async () => {
    const onScan = vi.fn();
    const { unmount } = renderHook(() => useBarcodeScanner({ onScan }));

    typeStream(product.sku, 120); // human typing
    await flushAsync();

    expect(onScan).not.toHaveBeenCalled();
    expect(useCartStore.getState().lines).toHaveLength(0);
    unmount();
  });

  it('suppresses confirmed scan keystrokes so they never reach form inputs', () => {
    const { unmount } = renderHook(() => useBarcodeScanner());
    const seen: boolean[] = [];
    // listener registered AFTER the hook's capture-phase interceptor
    const probe = (event: KeyboardEvent): void => {
      seen.push(event.defaultPrevented);
    };
    window.addEventListener('keydown', probe);

    for (const ch of '12345678') pressKey(ch, 5);

    // first chars pass (cadence unknown yet), later ones are suppressed
    expect(seen.slice(3).every(Boolean)).toBe(true);
    window.removeEventListener('keydown', probe);
    unmount();
  });
});
