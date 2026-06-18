import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatMoney } from '../lib/money';
import { apiErrorMessage } from '../services/api';
import {
  adjustStock,
  createCategory,
  createProduct,
  deactivateProduct,
  deleteCategory,
  listCategories,
  listProducts,
  pullCatalog,
  updateProduct,
} from '../services/catalog.service';
import { listDiscounts } from '../services/discounts.service';
import type { ApiCategory, ApiProduct, Discount } from '../types';

interface ProductDraft {
  sku: string;
  name: string;
  price: string;
  taxRate: string;
  costPrice: string;
  stockQty: string;
  lowStockThreshold: string;
  categoryId: string;
  discountId: string;
}

const EMPTY_DRAFT: ProductDraft = {
  sku: '',
  name: '',
  price: '',
  taxRate: '0',
  costPrice: '0',
  stockQty: '0',
  lowStockThreshold: '5',
  categoryId: '',
  discountId: '',
};

export function Inventory(): React.ReactElement {
  const [products, setProducts] = useState<ApiProduct[]>([]);
  const [categories, setCategories] = useState<ApiCategory[]>([]);
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ApiProduct | null>(null);
  const [creating, setCreating] = useState(false);
  const [restocking, setRestocking] = useState<ApiProduct | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const [productRows, categoryRows, discountRows] = await Promise.all([
        listProducts(includeInactive),
        listCategories(),
        listDiscounts(),
      ]);
      setProducts(productRows);
      setCategories(categoryRows);
      setDiscounts(discountRows.filter((d) => d.scope === 'PRODUCT'));
      setError(null);
      // Keep the register's offline mirror fresh after edits.
      void pullCatalog().catch(() => undefined);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }, [includeInactive]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <div className="space-y-6 p-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Inventory</h1>
          <p className="text-sm text-faint">
            Catalog & pricing. Stock shown is <span className="font-semibold">your branch's</span> —
            see the Stock page for every location.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-muted">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
            />
            show inactive
          </label>
          <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
            ＋ New product
          </button>
        </div>
      </header>

      {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      <CategoryBar categories={categories} onChanged={() => void refresh()} />

      <section className="card overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr>
              <th className="th">SKU</th>
              <th className="th">Name</th>
              <th className="th">Category</th>
              <th className="th text-right">Price</th>
              <th className="th text-right">Tax</th>
              <th className="th text-right">Stock @ branch</th>
              <th className="th">Actions</th>
            </tr>
          </thead>
          <tbody>
            {products.map((product) => {
              const low = product.stockQty <= product.lowStockThreshold;
              return (
                <tr key={product.id} className={`border-t border-line ${product.isActive ? '' : 'opacity-50'}`}>
                  <td className="td font-mono text-xs">{product.sku}</td>
                  <td className="td font-semibold">{product.name}</td>
                  <td className="td text-muted">
                    {categories.find((c) => c.id === product.categoryId)?.name ?? '—'}
                  </td>
                  <td className="td text-right">{formatMoney(product.price)}</td>
                  <td className="td text-right text-muted">{(Number(product.taxRate) * 100).toFixed(1)}%</td>
                  <td className="td text-right">
                    <span className={`badge ${low ? 'bg-warning-soft text-warning' : 'bg-hover text-muted'}`}>
                      {product.stockQty}
                    </span>
                  </td>
                  <td className="td">
                    <div className="flex gap-2">
                      <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => setRestocking(product)}>
                        Stock
                      </button>
                      <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => setEditing(product)}>
                        Edit
                      </button>
                      {product.isActive ? (
                        <button
                          type="button"
                          className="btn-danger !px-3 !py-1.5 text-xs"
                          onClick={() => {
                            void deactivateProduct(product.id).then(() => refresh()).catch((err) => setError(apiErrorMessage(err)));
                          }}
                        >
                          Deactivate
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-success !px-3 !py-1.5 text-xs"
                          onClick={() => {
                            void updateProduct(product.id, { isActive: true }).then(() => refresh()).catch((err) => setError(apiErrorMessage(err)));
                          }}
                        >
                          Activate
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {products.length === 0 && (
              <tr>
                <td className="td text-faint" colSpan={7}>No products yet — create the first one.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {(creating || editing) && (
        <ProductFormModal
          categories={categories}
          discounts={discounts}
          product={editing}
          onClose={() => {
            setCreating(false);
            setEditing(null);
          }}
          onSaved={() => {
            setCreating(false);
            setEditing(null);
            void refresh();
          }}
        />
      )}

      {restocking && (
        <RestockModal
          product={restocking}
          onClose={() => setRestocking(null)}
          onSaved={() => {
            setRestocking(null);
            void refresh();
          }}
        />
      )}
    </div>
  );
}

function CategoryBar({
  categories,
  onChanged,
}: {
  categories: ApiCategory[];
  onChanged: () => void;
}): React.ReactElement {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setError(null);
    try {
      await createCategory(name.trim());
      setName('');
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  return (
    <section className="card">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold text-muted">Categories:</span>
        {categories.map((category) => (
          <span key={category.id} className="badge bg-hover text-body">
            {category.name}
            <button
              type="button"
              className="text-faint hover:text-danger"
              title="Delete category"
              onClick={() => {
                void deleteCategory(category.id).then(onChanged).catch((err) => setError(apiErrorMessage(err)));
              }}
            >
              ✕
            </button>
          </span>
        ))}
        <form onSubmit={(e) => void submit(e)} className="ml-auto flex gap-2">
          <input
            className="input !w-48 !py-2 text-sm"
            placeholder="New category…"
            value={name}
            onChange={(e) => setName(e.target.value)}
            minLength={1}
            required
          />
          <button type="submit" className="btn-ghost !py-2 text-sm">Add</button>
        </form>
      </div>
      {error && <p className="mt-2 text-xs text-danger">{error}</p>}
    </section>
  );
}

function ProductFormModal({
  categories,
  discounts,
  product,
  onClose,
  onSaved,
}: {
  categories: ApiCategory[];
  discounts: Discount[];
  product: ApiProduct | null;
  onClose: () => void;
  onSaved: () => void;
}): React.ReactElement {
  const [draft, setDraft] = useState<ProductDraft>(
    product
      ? {
          sku: product.sku,
          name: product.name,
          price: product.price,
          taxRate: product.taxRate,
          costPrice: product.costPrice,
          stockQty: String(product.stockQty),
          lowStockThreshold: String(product.lowStockThreshold),
          categoryId: product.categoryId ?? '',
          discountId: product.discountId ?? '',
        }
      : EMPTY_DRAFT,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (patch: Partial<ProductDraft>): void => setDraft((d) => ({ ...d, ...patch }));

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const payload = {
      sku: draft.sku.trim(),
      name: draft.name.trim(),
      price: Number(draft.price),
      taxRate: Number(draft.taxRate),
      costPrice: Number(draft.costPrice),
      lowStockThreshold: Number(draft.lowStockThreshold),
      ...(draft.categoryId ? { categoryId: draft.categoryId } : {}),
    };
    try {
      if (product) {
        // Send discountId explicitly (null clears any existing assignment).
        await updateProduct(product.id, { ...payload, discountId: draft.discountId || null });
      } else {
        await createProduct({
          ...payload,
          stockQty: Number(draft.stockQty),
          ...(draft.discountId ? { discountId: draft.discountId } : {}),
        });
      }
      onSaved();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-6">
      <form onSubmit={(e) => void submit(e)} className="card max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{product ? `Edit ${product.name}` : 'New product'}</h2>
          <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={onClose}>✕</button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">SKU / barcode</label>
            <input className="input font-mono" value={draft.sku} onChange={(e) => set({ sku: e.target.value })} required data-allow-scanner />
          </div>
          <div>
            <label className="label">Name</label>
            <input className="input" value={draft.name} onChange={(e) => set({ name: e.target.value })} required />
          </div>
          <div>
            <label className="label">Price ($)</label>
            <input className="input" type="number" min={0} step="0.01" value={draft.price} onChange={(e) => set({ price: e.target.value })} required />
          </div>
          <div>
            <label className="label">Tax rate (0.08 = 8%)</label>
            <input className="input" type="number" min={0} max={1} step="0.0001" value={draft.taxRate} onChange={(e) => set({ taxRate: e.target.value })} />
          </div>
          <div>
            <label className="label">Cost price ($)</label>
            <input className="input" type="number" min={0} step="0.01" value={draft.costPrice} onChange={(e) => set({ costPrice: e.target.value })} />
          </div>
          <div>
            <label className="label">Category</label>
            <select className="input" value={draft.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
              <option value="">— none —</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Discount</label>
            <select className="input" value={draft.discountId} onChange={(e) => set({ discountId: e.target.value })}>
              <option value="">— none —</option>
              {discounts.map((discount) => (
                <option key={discount.id} value={discount.id}>
                  {discount.name} ({discount.type === 'PERCENT' ? `${discount.value}%` : formatMoney(discount.value)})
                </option>
              ))}
            </select>
          </div>
          {!product && (
            <div>
              <label className="label">Opening stock</label>
              <input className="input" type="number" min={0} step={1} value={draft.stockQty} onChange={(e) => set({ stockQty: e.target.value })} />
            </div>
          )}
          <div>
            <label className="label">Low-stock threshold</label>
            <input className="input" type="number" min={0} step={1} value={draft.lowStockThreshold} onChange={(e) => set({ lowStockThreshold: e.target.value })} />
          </div>
        </div>
        {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
        <button type="submit" disabled={busy} className="btn-primary w-full">
          {busy ? 'Saving…' : product ? 'Save changes' : 'Create product'}
        </button>
      </form>
    </div>
  );
}

function RestockModal({
  product,
  onClose,
  onSaved,
}: {
  product: ApiProduct;
  onClose: () => void;
  onSaved: () => void;
}): React.ReactElement {
  const [changeQty, setChangeQty] = useState('');
  const [reason, setReason] = useState<'RESTOCK' | 'ADJUSTMENT'>('RESTOCK');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const qty = Number(changeQty);
    if (!Number.isInteger(qty) || qty === 0) {
      setError('Enter a non-zero whole number (negative = remove stock)');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adjustStock(product.id, { changeQty: qty, reason, note: note.trim() || undefined });
      onSaved();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-6">
      <form onSubmit={(e) => void submit(e)} className="card max-h-[90vh] w-full max-w-sm space-y-4 overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Adjust stock</h2>
          <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={onClose}>✕</button>
        </div>
        <p className="text-sm text-muted">
          {product.name} — currently <span className="font-bold text-body">{product.stockQty}</span> on hand
        </p>
        <div>
          <label className="label">Change (+ add / − remove)</label>
          <input
            className="input"
            type="number"
            step={1}
            value={changeQty}
            onChange={(e) => setChangeQty(e.target.value)}
            placeholder="+50"
            required
            autoFocus
          />
        </div>
        <div>
          <label className="label">Reason</label>
          <select className="input" value={reason} onChange={(e) => setReason(e.target.value as 'RESTOCK' | 'ADJUSTMENT')}>
            <option value="RESTOCK">RESTOCK</option>
            <option value="ADJUSTMENT">ADJUSTMENT</option>
          </select>
        </div>
        <div>
          <label className="label">Note</label>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Weekly delivery" />
        </div>
        {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
        <button type="submit" disabled={busy} className="btn-primary w-full">Apply</button>
      </form>
    </div>
  );
}
