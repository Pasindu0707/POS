import Dexie, { type Table } from 'dexie';
import type {
  ApiCategory,
  ApiCustomer,
  ApiProduct,
  Discount,
  LocalCategory,
  LocalCustomer,
  LocalDiscount,
  LocalLineItem,
  LocalProduct,
  LocalTransaction,
  SyncAlertRow,
  SyncQueueRow,
} from '../types';

/**
 * IndexedDB is the register's single source of truth. Every register-screen
 * read and every checkout write goes through this database; the network is
 * only ever touched by the catalog hydrator and the background sync worker.
 */
export class PosDatabase extends Dexie {
  products!: Table<LocalProduct, string>;
  categories!: Table<LocalCategory, string>;
  customers!: Table<LocalCustomer, string>;
  discounts!: Table<LocalDiscount, string>;
  local_transactions!: Table<LocalTransaction, string>;
  local_line_items!: Table<LocalLineItem, string>;
  sync_queue!: Table<SyncQueueRow, string>;
  sync_alerts!: Table<SyncAlertRow, string>;

  constructor(name = 'pos-client') {
    super(name);
    this.version(1).stores({
      products: 'id, sku, name, price, tax_rate, cost_price, category_id, tenant_id',
      categories: 'id, name, tenant_id',
      customers: 'id, name, phone, email, loyalty_points, tenant_id',
      local_transactions:
        'id, employee_id, customer_id, total, tax_total, status, payment_status, created_at, synced',
      local_line_items:
        'id, transaction_id, product_id, qty, unit_price_snapshot, tax_rate_snapshot, discount_snapshot',
      sync_queue: 'id, payload_type, status, retry_count, created_at',
      sync_alerts: 'id, transaction_id, severity, created_at, acknowledged',
    });
    // v2 — adds the discounts mirror (bill + product discounts cached offline).
    this.version(2).stores({
      discounts: 'id, scope, is_active, tenant_id',
    });
  }
}

export const db = new PosDatabase();

// ---------- Server → local mappers (catalog hydration) ----------

export function toLocalProduct(p: ApiProduct): LocalProduct {
  // Only an active product-scope discount is cached for auto-apply on the register.
  const d = p.discount && p.discount.isActive && p.discount.scope === 'PRODUCT' ? p.discount : null;
  return {
    id: p.id,
    sku: p.sku,
    name: p.name,
    price: Number(p.price),
    tax_rate: Number(p.taxRate),
    cost_price: Number(p.costPrice),
    stock_qty: p.stockQty,
    low_stock_threshold: p.lowStockThreshold,
    is_active: p.isActive ? 1 : 0,
    category_id: p.categoryId,
    tenant_id: p.tenantId,
    discount_type: d ? d.type : null,
    discount_value: d ? Number(d.value) : null,
    discount_name: d ? d.name : null,
  };
}

export function toLocalDiscount(d: Discount): LocalDiscount {
  return {
    id: d.id,
    name: d.name,
    type: d.type,
    value: Number(d.value),
    scope: d.scope,
    is_active: d.isActive ? 1 : 0,
    tenant_id: d.tenantId,
  };
}

export function toLocalCategory(c: ApiCategory): LocalCategory {
  return { id: c.id, name: c.name, tenant_id: c.tenantId };
}

export function toLocalCustomer(c: ApiCustomer, loyaltyPoints = 0): LocalCustomer {
  return {
    id: c.id,
    name: c.fullName,
    phone: c.phone,
    email: c.email,
    loyalty_points: loyaltyPoints,
    tenant_id: c.tenantId,
  };
}

/** Replace the local catalog mirror atomically (full pull). */
export async function hydrateCatalog(
  products: ApiProduct[],
  categories: ApiCategory[],
  customers: ApiCustomer[],
  discounts: Discount[] = [],
): Promise<void> {
  await db.transaction(
    'rw',
    [db.products, db.categories, db.customers, db.discounts],
    async () => {
      await db.products.clear();
      await db.products.bulkPut(products.map(toLocalProduct));
      await db.categories.clear();
      await db.categories.bulkPut(categories.map(toLocalCategory));
      await db.discounts.clear();
      await db.discounts.bulkPut(discounts.map(toLocalDiscount));
      // Preserve loyalty point mirrors already cached for known customers.
      const existing = new Map(
        (await db.customers.toArray()).map((c) => [c.id, c.loyalty_points]),
      );
      await db.customers.clear();
      await db.customers.bulkPut(customers.map((c) => toLocalCustomer(c, existing.get(c.id) ?? 0)));
    },
  );
}

/** Decrement the cached stock mirror after a local sale so low-stock badges stay honest offline. */
export async function applyLocalStockMovement(items: { product_id: string; qty: number }[]): Promise<void> {
  await db.transaction('rw', db.products, async () => {
    for (const item of items) {
      const product = await db.products.get(item.product_id);
      if (product) {
        await db.products.update(item.product_id, { stock_qty: product.stock_qty - item.qty });
      }
    }
  });
}

/** Wipe tenant-scoped data on logout / tenant switch. */
export async function clearLocalData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.products,
      db.categories,
      db.customers,
      db.discounts,
      db.local_transactions,
      db.local_line_items,
      db.sync_queue,
      db.sync_alerts,
    ],
    async () => {
      await Promise.all(db.tables.map((table) => table.clear()));
    },
  );
}
