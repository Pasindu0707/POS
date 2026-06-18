import { describe, expect, it } from 'vitest';
import type { CartLine } from '../types';
import { computeCartTotals, lineTax, lineTotal, round2 } from './money';

function line(partial: Partial<CartLine>): CartLine {
  return {
    lineId: 'L1',
    productId: 'P1',
    sku: 'SKU-1',
    name: 'Test',
    qty: 1,
    unitPriceSnapshot: 0,
    taxRateSnapshot: 0,
    discountSnapshot: 0,
    discountType: null,
    discountValue: null,
    discountName: null,
    ...partial,
  };
}

describe('money engine (mirrors POS-Core CheckoutEngine)', () => {
  it('rounds half-up at the cent boundary', () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(2.675)).toBe(2.68);
    expect(round2(0.1 + 0.2)).toBe(0.3);
  });

  it('computes tax on the discounted taxable base', () => {
    const l = line({ unitPriceSnapshot: 3.5, qty: 2, discountSnapshot: 1, taxRateSnapshot: 0.08 });
    // gross 7.00 → taxable 6.00 → tax 0.48 → lineTotal 6.48
    expect(lineTax(l)).toBe(0.48);
    expect(lineTotal(l)).toBe(6.48);
  });

  it('clamps taxable at zero when discount exceeds gross', () => {
    const l = line({ unitPriceSnapshot: 1, qty: 1, discountSnapshot: 5, taxRateSnapshot: 0.1 });
    expect(lineTax(l)).toBe(0);
    expect(lineTotal(l)).toBe(0);
  });

  it('aggregates totals exactly like the backend: total = subtotal - discounts + tax', () => {
    const lines = [
      line({ lineId: 'a', unitPriceSnapshot: 3.5, qty: 2, taxRateSnapshot: 0.08 }),
      line({ lineId: 'b', unitPriceSnapshot: 12.99, qty: 1, discountSnapshot: 2, taxRateSnapshot: 0.08 }),
      line({ lineId: 'c', unitPriceSnapshot: 0.99, qty: 3, taxRateSnapshot: 0 }),
    ];
    const totals = computeCartTotals(lines);
    expect(totals.subtotal).toBe(round2(7 + 12.99 + 2.97)); // 22.96
    expect(totals.discountTotal).toBe(2);
    // tax: 7*0.08=0.56 ; (12.99-2)*0.08=0.8792→0.88 ; 0 → 1.44
    expect(totals.taxTotal).toBe(1.44);
    expect(totals.total).toBe(round2(22.96 - 2 + 1.44)); // 22.40
  });

  it('handles an empty cart', () => {
    expect(computeCartTotals([])).toEqual({ subtotal: 0, taxTotal: 0, discountTotal: 0, total: 0 });
  });
});
