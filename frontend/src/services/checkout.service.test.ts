import { beforeEach, describe, expect, it } from 'vitest';
import { clearLocalData, db } from '../db/pos-database';
import type { CartLine, LocalProduct, OfflineTransactionPayload } from '../types';
import { CheckoutError, checkoutCash } from './checkout.service';

const product: LocalProduct = {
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

function cartLine(partial: Partial<CartLine> = {}): CartLine {
  return {
    lineId: 'L1',
    productId: product.id,
    sku: product.sku,
    name: product.name,
    qty: 2,
    unitPriceSnapshot: 3.5,
    taxRateSnapshot: 0.08,
    discountSnapshot: 0,
    discountType: null,
    discountValue: null,
    discountName: null,
    ...partial,
  };
}

describe('checkoutCash — atomic offline Dexie checkout', () => {
  beforeEach(async () => {
    await db.open();
    await clearLocalData();
    await db.products.add(product);
  });

  it('writes transaction + line items + sync_queue job in one pass', async () => {
    const receipt = await checkoutCash({
      lines: [cartLine()],
      employeeId: 'emp-1',
      tenantId: 'tenant-1',
      customerId: null,
      tenders: [{ method: 'CASH', amount: 10, cashReceived: 10 }],
    });

    // gross 7.00, tax 0.56, total 7.56, change 2.44
    expect(receipt.transaction.total).toBe(7.56);
    expect(receipt.changeGiven).toBe(2.44);
    expect(receipt.transaction.synced).toBe(0);

    expect(await db.local_transactions.count()).toBe(1);
    expect(await db.local_line_items.count()).toBe(1);
    expect(await db.sync_queue.count()).toBe(1);
  });

  it('hard-codes unit_price/tax_rate/discount snapshots into the line item', async () => {
    await checkoutCash({
      lines: [cartLine({ discountSnapshot: 1 })],
      employeeId: 'emp-1',
      tenantId: 'tenant-1',
      customerId: null,
      tenders: [{ method: 'CASH', amount: 20, cashReceived: 20 }],
    });
    const [item] = await db.local_line_items.toArray();
    expect(item.unit_price_snapshot).toBe(3.5);
    expect(item.tax_rate_snapshot).toBe(0.08);
    expect(item.discount_snapshot).toBe(1);
    // taxable 6.00 → tax 0.48 → line_total 6.48
    expect(item.line_total).toBe(6.48);
  });

  it('enqueues the exact /sync/flush wire payload (camelCase, absolute snapshots)', async () => {
    const receipt = await checkoutCash({
      lines: [cartLine()],
      employeeId: 'emp-1',
      tenantId: 'tenant-1',
      customerId: 'cust-9',
      tenders: [{ method: 'CASH', amount: 10, cashReceived: 10 }],
    });
    const [job] = await db.sync_queue.toArray();
    expect(job.status).toBe('PENDING');
    expect(job.payload_type).toBe('TRANSACTION');

    const wire = JSON.parse(job.payload) as OfflineTransactionPayload;
    expect(wire.id).toBe(receipt.transaction.id);
    expect(wire.customerId).toBe('cust-9');
    expect(wire.idempotencyKey.length).toBeGreaterThanOrEqual(8);
    expect(wire.clientCreatedAt).toBe(receipt.transaction.created_at);
    expect(wire.items[0]).toEqual({
      productId: product.id,
      qty: 2,
      unitPriceSnapshot: 3.5,
      taxRateSnapshot: 0.08,
      discount: 0,
    });
    expect(wire.payment).toEqual({ method: 'CASH', cashReceived: 10 });
  });

  it('decrements the cached stock mirror', async () => {
    await checkoutCash({
      lines: [cartLine()],
      employeeId: 'emp-1',
      tenantId: 'tenant-1',
      customerId: null,
      tenders: [{ method: 'CASH', amount: 10, cashReceived: 10 }],
    });
    const cached = await db.products.get(product.id);
    expect(cached?.stock_qty).toBe(98);
  });

  it('rejects insufficient cash without writing anything', async () => {
    await expect(
      checkoutCash({
        lines: [cartLine()],
        employeeId: 'emp-1',
        tenantId: 'tenant-1',
        customerId: null,
        tenders: [{ method: 'CASH', amount: 1, cashReceived: 1 }],
      }),
    ).rejects.toBeInstanceOf(CheckoutError);
    expect(await db.local_transactions.count()).toBe(0);
    expect(await db.sync_queue.count()).toBe(0);
  });

  it('rejects an empty cart', async () => {
    await expect(
      checkoutCash({
        lines: [],
        employeeId: 'emp-1',
        tenantId: 'tenant-1',
        customerId: null,
        tenders: [{ method: 'CASH', amount: 10, cashReceived: 10 }],
      }),
    ).rejects.toBeInstanceOf(CheckoutError);
  });
});
