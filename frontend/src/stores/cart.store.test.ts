import { beforeEach, describe, expect, it } from 'vitest';
import type { LocalProduct } from '../types';
import { useCartStore } from './cart.store';

const espresso: LocalProduct = {
  id: '11111111-1111-4111-8111-111111111111',
  sku: 'SKU-ESP-001',
  name: 'Espresso (double)',
  price: 3.5,
  tax_rate: 0.08,
  cost_price: 1.2,
  stock_qty: 100,
  low_stock_threshold: 10,
  is_active: 1,
  category_id: null,
  tenant_id: 'tenant-1',
  discount_type: null,
  discount_value: null,
  discount_name: null,
};

const latte: LocalProduct = { ...espresso, id: '22222222-2222-4222-8222-222222222222', sku: 'SKU-LAT-001', name: 'Latte', price: 4.75 };

describe('useCartStore', () => {
  beforeEach(() => {
    useCartStore.getState().clear();
  });

  it('adds a product with frozen price/tax snapshots', () => {
    useCartStore.getState().addProduct(espresso);
    const [line] = useCartStore.getState().lines;
    expect(line.unitPriceSnapshot).toBe(3.5);
    expect(line.taxRateSnapshot).toBe(0.08);
    expect(line.discountSnapshot).toBe(0);
    expect(line.qty).toBe(1);
  });

  it('merges repeat adds of the same product into one line', () => {
    useCartStore.getState().addProduct(espresso);
    useCartStore.getState().addProduct(espresso, 2);
    expect(useCartStore.getState().lines).toHaveLength(1);
    expect(useCartStore.getState().lines[0].qty).toBe(3);
  });

  it('keeps the cart snapshot immutable when the catalog price changes later', () => {
    useCartStore.getState().addProduct(espresso);
    const repriced = { ...espresso, price: 9.99 };
    useCartStore.getState().addProduct(repriced); // new price → new line, old snapshot intact
    const lines = useCartStore.getState().lines;
    expect(lines[0].unitPriceSnapshot).toBe(3.5);
    expect(lines).toHaveLength(2);
    expect(lines[1].unitPriceSnapshot).toBe(9.99);
  });

  it('increment/decrement adjust quantity and drop lines at zero', () => {
    useCartStore.getState().addProduct(espresso);
    const lineId = useCartStore.getState().lines[0].lineId;
    useCartStore.getState().increment(lineId);
    expect(useCartStore.getState().lines[0].qty).toBe(2);
    useCartStore.getState().decrement(lineId);
    useCartStore.getState().decrement(lineId);
    expect(useCartStore.getState().lines).toHaveLength(0);
  });

  it('applies line discounts and computes backend-identical totals', () => {
    useCartStore.getState().addProduct(espresso, 2); // gross 7.00
    useCartStore.getState().addProduct(latte); // gross 4.75
    const espLine = useCartStore.getState().lines[0];
    useCartStore.getState().setLineDiscount(espLine.lineId, 1);
    const totals = useCartStore.getState().totals();
    expect(totals.subtotal).toBe(11.75);
    expect(totals.discountTotal).toBe(1);
    // tax: (7-1)*0.08=0.48 ; 4.75*0.08=0.38 → 0.86
    expect(totals.taxTotal).toBe(0.86);
    expect(totals.total).toBe(11.61);
  });

  it('clear() flushes lines and the attached customer', () => {
    useCartStore.getState().addProduct(espresso);
    useCartStore.getState().setCustomer({
      id: 'c1',
      name: 'Alice',
      phone: null,
      email: null,
      loyalty_points: 10,
      tenant_id: 'tenant-1',
    });
    useCartStore.getState().clear();
    expect(useCartStore.getState().lines).toHaveLength(0);
    expect(useCartStore.getState().customer).toBeNull();
  });
});
