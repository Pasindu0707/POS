import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { PaymentModal } from '../components/PaymentModal';
import { ReceiptOverlay } from '../components/ReceiptOverlay';
import { db } from '../db/pos-database';
import { useBarcodeScanner } from '../hooks/useBarcodeScanner';
import {
  applyBillDiscount,
  computeCartTotals,
  computeDiscountAmount,
  formatMoney,
  lineTotal,
} from '../lib/money';
import type { CheckoutReceipt } from '../services/checkout.service';
import { useCartStore } from '../stores/cart.store';
import type { LocalCustomer, LocalProduct } from '../types';

/**
 * High-velocity 1080p touchscreen register.
 * Left: category tabs + product grid. Right: live cart + totals + tender.
 * All catalog reads come from IndexedDB — the screen is fully offline-capable.
 */
export function Register(): React.ReactElement {
  const [categoryId, setCategoryId] = useState<string | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [receipt, setReceipt] = useState<CheckoutReceipt | null>(null);
  const [scanToast, setScanToast] = useState<string | null>(null);

  const lines = useCartStore((s) => s.lines);
  const billDiscount = useCartStore((s) => s.billDiscount);
  // Bill discount is distributed across lines so the displayed totals exactly
  // match what the checkout will charge.
  const effectiveLines = useMemo(() => applyBillDiscount(lines, billDiscount), [lines, billDiscount]);
  const totals = useMemo(() => computeCartTotals(effectiveLines), [effectiveLines]);
  const billDiscountAmount = useMemo(
    () => (billDiscount ? computeDiscountAmount(totals.subtotal, billDiscount.type, billDiscount.value) : 0),
    [billDiscount, totals.subtotal],
  );

  useBarcodeScanner({
    onScan: (sku, matched) => {
      setScanToast(matched ? `✓ Scanned ${sku}` : `✗ Unknown barcode ${sku}`);
      setTimeout(() => setScanToast(null), 2500);
    },
    enabled: !receipt,
  });

  const categories = useLiveQuery(() => db.categories.orderBy('name').toArray(), []) ?? [];
  const products = useLiveQuery(() => db.products.toArray(), []) ?? [];
  const billDiscounts =
    useLiveQuery(
      () => db.discounts.where('scope').equals('BILL').filter((d) => d.is_active === 1).toArray(),
      [],
    ) ?? [];
  // Item-level discounts (product + manual) shown separately from the bill discount.
  const lineDiscountTotal = useMemo(() => computeCartTotals(lines).discountTotal, [lines]);

  const visibleProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products
      .filter((p) => p.is_active === 1)
      .filter((p) => categoryId === 'ALL' || p.category_id === categoryId)
      .filter(
        (p) => term === '' || p.name.toLowerCase().includes(term) || p.sku.toLowerCase().includes(term),
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [products, categoryId, search]);

  return (
    <div className="grid h-full grid-cols-[1fr_420px]">
      {/* ---------- Left pane: catalog ---------- */}
      <section className="flex min-h-0 flex-col p-4">
        <div className="mb-3 flex items-center gap-3">
          <input
            className="input max-w-xs"
            placeholder="Search name or SKU…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {scanToast && (
            <span
              className={`badge ${
                scanToast.startsWith('✓') ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'
              }`}
            >
              {scanToast}
            </span>
          )}
        </div>

        <div className="mb-3 flex flex-wrap gap-2">
          <CategoryTab active={categoryId === 'ALL'} onClick={() => setCategoryId('ALL')} label="All" />
          {categories.map((cat) => (
            <CategoryTab
              key={cat.id}
              active={categoryId === cat.id}
              onClick={() => setCategoryId(cat.id)}
              label={cat.name}
            />
          ))}
        </div>

        <div className="grid min-h-0 flex-1 auto-rows-min grid-cols-3 gap-3 overflow-y-auto pb-4 2xl:grid-cols-4">
          {visibleProducts.map((product) => (
            <ProductTile key={product.id} product={product} />
          ))}
          {visibleProducts.length === 0 && (
            <p className="col-span-full mt-12 text-center text-sm text-faint">
              No products in the local catalog. Connect once so the terminal can hydrate its mirror.
            </p>
          )}
        </div>
      </section>

      {/* ---------- Right pane: cart ---------- */}
      <section className="flex min-h-0 flex-col border-l border-line bg-card/50">
        <CustomerPicker />
        <div className="min-h-0 flex-1 overflow-y-auto px-4">
          {lines.length === 0 ? (
            <div className="mt-16 text-center text-sm text-faint">
              <p className="mb-2 text-4xl">🛒</p>
              Tap products or scan barcodes to start a sale.
            </div>
          ) : (
            <ul className="space-y-2 py-2">
              {lines.map((line) => (
                <CartRow key={line.lineId} lineId={line.lineId} />
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-1.5 border-t border-line p-4 text-sm">
          {billDiscounts.length > 0 && (
            <select
              className="input mb-1 w-full !py-1.5 text-xs"
              value={billDiscount ? `${billDiscount.type}:${billDiscount.value}:${billDiscount.name}` : ''}
              onChange={(e) => {
                const v = e.target.value;
                if (!v) {
                  useCartStore.getState().setBillDiscount(null);
                  return;
                }
                const d = billDiscounts.find((b) => `${b.type}:${b.value}:${b.name}` === v);
                if (d) useCartStore.getState().setBillDiscount({ type: d.type, value: d.value, name: d.name });
              }}
            >
              <option value="">No bill discount</option>
              {billDiscounts.map((d) => (
                <option key={d.id} value={`${d.type}:${d.value}:${d.name}`}>
                  {d.name} ({d.type === 'PERCENT' ? `${d.value}%` : formatMoney(d.value)})
                </option>
              ))}
            </select>
          )}
          <TotalRow label="Subtotal" value={totals.subtotal} />
          {lineDiscountTotal > 0 && <TotalRow label="Item discounts" value={-lineDiscountTotal} muted />}
          {billDiscountAmount > 0 && (
            <TotalRow label={`Bill discount${billDiscount ? ` · ${billDiscount.name}` : ''}`} value={-billDiscountAmount} muted />
          )}
          <TotalRow label="Tax" value={totals.taxTotal} muted />
          <div className="flex items-center justify-between pt-2 text-xl font-black">
            <span>Total</span>
            <span className="text-primary">{formatMoney(totals.total)}</span>
          </div>
          <div className="grid grid-cols-[1fr_2fr] gap-2 pt-3">
            <button
              type="button"
              className="btn-ghost"
              disabled={lines.length === 0}
              onClick={() => useCartStore.getState().clear()}
            >
              Clear
            </button>
            <button
              type="button"
              className="btn-success text-lg"
              disabled={lines.length === 0}
              onClick={() => setPaymentOpen(true)}
            >
              Charge {formatMoney(totals.total)}
            </button>
          </div>
        </div>
      </section>

      {paymentOpen && (
        <PaymentModal
          onClose={() => setPaymentOpen(false)}
          onCompleted={(completed) => {
            setPaymentOpen(false);
            setReceipt(completed);
            useCartStore.getState().clear();
          }}
        />
      )}
      {receipt && <ReceiptOverlay receipt={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}

function CategoryTab({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}): React.ReactElement {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl px-5 py-2.5 text-sm font-bold transition-colors ${
        active ? 'bg-primary text-white' : 'bg-hover text-muted hover:bg-line'
      }`}
    >
      {label}
    </button>
  );
}

function ProductTile({ product }: { product: LocalProduct }): React.ReactElement {
  const lowStock = product.stock_qty <= product.low_stock_threshold;
  return (
    <button
      type="button"
      onClick={() => useCartStore.getState().addProduct(product)}
      className="relative flex min-h-[110px] flex-col justify-between rounded-2xl border border-line bg-card p-4 text-left transition-colors hover:border-primary active:bg-hover"
    >
      {lowStock && (
        <span
          className={`absolute right-2 top-2 badge ${
            product.stock_qty <= 0 ? 'bg-danger-soft text-danger' : 'bg-warning-soft text-warning'
          }`}
        >
          {product.stock_qty <= 0 ? 'OUT' : `LOW ${product.stock_qty}`}
        </span>
      )}
      <div>
        <p className="pr-14 text-sm font-bold leading-snug">{product.name}</p>
        <p className="mt-0.5 font-mono text-[10px] text-faint">{product.sku}</p>
      </div>
      <div className="flex items-end justify-between gap-2">
        <p className="text-lg font-black text-primary">{formatMoney(product.price)}</p>
        {product.discount_name && product.discount_type && product.discount_value !== null && (
          <span className="badge bg-warning-soft text-warning">
            ▼ {product.discount_type === 'PERCENT' ? `${product.discount_value}%` : formatMoney(product.discount_value)}
          </span>
        )}
      </div>
    </button>
  );
}

function CartRow({ lineId }: { lineId: string }): React.ReactElement | null {
  const line = useCartStore((s) => s.lines.find((l) => l.lineId === lineId));
  const [discountOpen, setDiscountOpen] = useState(false);
  if (!line) return null;
  const cart = useCartStore.getState();

  return (
    <li className="rounded-xl bg-ground p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{line.name}</p>
          <p className="text-xs text-faint">
            {formatMoney(line.unitPriceSnapshot)} × {line.qty}
            {line.taxRateSnapshot > 0 && ` · tax ${(line.taxRateSnapshot * 100).toFixed(1)}%`}
          </p>
          {line.discountName && (
            <p className="text-[11px] font-semibold text-warning">▼ {line.discountName}</p>
          )}
        </div>
        <p className="text-sm font-bold">{formatMoney(lineTotal(line))}</p>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <button type="button" className="btn-ghost !px-4 !py-1.5 text-lg" onClick={() => cart.decrement(lineId)}>
          −
        </button>
        <span className="w-8 text-center font-bold">{line.qty}</span>
        <button type="button" className="btn-ghost !px-4 !py-1.5 text-lg" onClick={() => cart.increment(lineId)}>
          +
        </button>
        <button
          type="button"
          className={`btn-ghost !px-3 !py-1.5 text-xs ${line.discountSnapshot > 0 ? '!bg-warning-soft !text-warning' : ''}`}
          onClick={() => setDiscountOpen((open) => !open)}
        >
          {line.discountSnapshot > 0 ? `−${formatMoney(line.discountSnapshot)}` : '% Disc'}
        </button>
        <span className="flex-1" />
        <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs text-danger" onClick={() => cart.removeLine(lineId)}>
          ✕
        </button>
      </div>
      {discountOpen && (
        <div className="mt-2 flex items-center gap-2">
          <input
            type="number"
            min={0}
            step="0.01"
            className="input !py-1.5 text-xs"
            placeholder="Absolute discount for this line ($)"
            value={line.discountSnapshot || ''}
            onChange={(e) => cart.setLineDiscount(lineId, Number(e.target.value) || 0)}
            data-allow-scanner
          />
          <button type="button" className="btn-primary !px-3 !py-1.5 text-xs" onClick={() => setDiscountOpen(false)}>
            Done
          </button>
        </div>
      )}
    </li>
  );
}

function CustomerPicker(): React.ReactElement {
  const customer = useCartStore((s) => s.customer);
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');

  const matches =
    useLiveQuery(async () => {
      if (!open) return [] as LocalCustomer[];
      const all = await db.customers.toArray();
      const t = term.trim().toLowerCase();
      return t === ''
        ? all.slice(0, 8)
        : all
            .filter(
              (c) =>
                c.name.toLowerCase().includes(t) ||
                (c.phone ?? '').includes(t) ||
                (c.email ?? '').toLowerCase().includes(t),
            )
            .slice(0, 8);
    }, [open, term]) ?? [];

  return (
    <div className="border-b border-line p-4">
      {customer ? (
        <div className="flex items-center justify-between rounded-xl bg-primary/10 px-4 py-3">
          <div>
            <p className="text-sm font-bold text-primary">{customer.name}</p>
            <p className="text-xs text-muted">{customer.loyalty_points} pts cached</p>
          </div>
          <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => useCartStore.getState().setCustomer(null)}>
            Detach
          </button>
        </div>
      ) : (
        <button type="button" className="btn-ghost w-full" onClick={() => setOpen((o) => !o)}>
          👤 Attach customer (loyalty)
        </button>
      )}
      {open && !customer && (
        <div className="mt-2 space-y-2">
          <input
            className="input"
            placeholder="Search name / phone / email…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            autoFocus
          />
          <ul className="max-h-44 space-y-1 overflow-y-auto">
            {matches.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="w-full rounded-lg bg-ground px-3 py-2 text-left text-sm hover:bg-hover"
                  onClick={() => {
                    useCartStore.getState().setCustomer(c);
                    setOpen(false);
                    setTerm('');
                  }}
                >
                  <span className="font-semibold">{c.name}</span>
                  <span className="ml-2 text-xs text-faint">{c.phone ?? c.email ?? ''}</span>
                </button>
              </li>
            ))}
            {matches.length === 0 && <li className="px-3 py-2 text-xs text-faint">No local matches.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

function TotalRow({ label, value, muted }: { label: string; value: number; muted?: boolean }): React.ReactElement {
  return (
    <div className={`flex items-center justify-between ${muted ? 'text-muted' : ''}`}>
      <span>{label}</span>
      <span className="font-semibold">{formatMoney(value)}</span>
    </div>
  );
}
