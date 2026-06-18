import { beforeEach, describe, expect, it } from 'vitest';
import type { ApiCategory, ApiCustomer, ApiProduct } from '../types';
import { applyLocalStockMovement, clearLocalData, db, hydrateCatalog, toLocalProduct } from './pos-database';

const apiProduct: ApiProduct = {
  id: '11111111-1111-4111-8111-111111111111',
  tenantId: 'tenant-1',
  categoryId: 'cat-1',
  discountId: null,
  sku: 'SKU-ESP-001',
  name: 'Espresso (double)',
  price: '3.50',
  taxRate: '0.0800',
  costPrice: '1.20',
  stockQty: 100,
  lowStockThreshold: 10,
  isActive: true,
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
};

const apiCategory: ApiCategory = {
  id: 'cat-1',
  tenantId: 'tenant-1',
  name: 'Beverages',
  createdAt: '2026-06-01T00:00:00.000Z',
};

const apiCustomer: ApiCustomer = {
  id: 'cust-1',
  tenantId: 'tenant-1',
  fullName: 'Alice Buyer',
  email: 'alice@example.com',
  phone: '+15551234567',
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
};

describe('PosDatabase (Dexie / IndexedDB)', () => {
  beforeEach(async () => {
    await db.open();
    await clearLocalData();
  });

  it('maps server Decimal strings to numeric local rows', () => {
    const local = toLocalProduct(apiProduct);
    expect(local.price).toBe(3.5);
    expect(local.tax_rate).toBe(0.08);
    expect(local.cost_price).toBe(1.2);
    expect(local.is_active).toBe(1);
  });

  it('hydrates the catalog mirror atomically and supports SKU index lookups', async () => {
    await hydrateCatalog([apiProduct], [apiCategory], [apiCustomer]);
    const bySku = await db.products.where('sku').equals('SKU-ESP-001').first();
    expect(bySku?.name).toBe('Espresso (double)');
    expect(await db.categories.count()).toBe(1);
    expect(await db.customers.count()).toBe(1);
  });

  it('re-hydration replaces the mirror but preserves cached loyalty points', async () => {
    await hydrateCatalog([apiProduct], [apiCategory], [apiCustomer]);
    await db.customers.update('cust-1', { loyalty_points: 42 });
    await hydrateCatalog([apiProduct], [apiCategory], [apiCustomer]);
    const customer = await db.customers.get('cust-1');
    expect(customer?.loyalty_points).toBe(42);
  });

  it('applyLocalStockMovement decrements the cached stock mirror', async () => {
    await hydrateCatalog([apiProduct], [], []);
    await applyLocalStockMovement([{ product_id: apiProduct.id, qty: 3 }]);
    const product = await db.products.get(apiProduct.id);
    expect(product?.stock_qty).toBe(97);
  });

  it('indexes local_transactions on the synced flag for the sync worker', async () => {
    await db.local_transactions.bulkAdd([
      makeTx('a', 0),
      makeTx('b', 1),
      makeTx('c', 0),
    ]);
    const unsynced = await db.local_transactions.where('synced').equals(0).toArray();
    expect(unsynced.map((t) => t.id).sort()).toEqual(['a', 'c']);
  });

  it('clearLocalData wipes every table', async () => {
    await hydrateCatalog([apiProduct], [apiCategory], [apiCustomer]);
    await clearLocalData();
    expect(await db.products.count()).toBe(0);
    expect(await db.customers.count()).toBe(0);
  });
});

function makeTx(id: string, synced: 0 | 1) {
  return {
    id,
    employee_id: 'emp-1',
    customer_id: null,
    subtotal: 10,
    tax_total: 0.8,
    discount_total: 0,
    total: 10.8,
    status: 'COMPLETED' as const,
    payment_status: 'PAID' as const,
    payment_method: 'CASH' as const,
    cash_received: 20,
    change_given: 9.2,
    idempotency_key: `key-${id}-12345`,
    created_at: new Date().toISOString(),
    synced,
    tenant_id: 'tenant-1',
  };
}
