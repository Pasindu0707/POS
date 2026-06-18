import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatMoney } from '../lib/money';
import { apiErrorMessage } from '../services/api';
import { pullCatalog } from '../services/catalog.service';
import {
  createDiscount,
  deleteDiscount,
  listDiscounts,
  updateDiscount,
} from '../services/discounts.service';
import type { Discount, DiscountScope, DiscountType } from '../types';

interface DiscountDraft {
  name: string;
  type: DiscountType;
  value: string;
  scope: DiscountScope;
  isActive: boolean;
}

const EMPTY_DRAFT: DiscountDraft = {
  name: '',
  type: 'PERCENT',
  value: '10',
  scope: 'PRODUCT',
  isActive: true,
};

export function Discounts(): React.ReactElement {
  const [discounts, setDiscounts] = useState<Discount[]>([]);
  const [draft, setDraft] = useState<DiscountDraft>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setDiscounts(await listDiscounts());
      setError(null);
      // Keep the register's offline mirror fresh after discount changes.
      void pullCatalog().catch(() => undefined);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const set = (patch: Partial<DiscountDraft>): void => setDraft((d) => ({ ...d, ...patch }));

  const resetForm = (): void => {
    setDraft(EMPTY_DRAFT);
    setEditingId(null);
  };

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const payload = {
      name: draft.name.trim(),
      type: draft.type,
      value: Number(draft.value),
      scope: draft.scope,
      isActive: draft.isActive,
    };
    try {
      if (editingId) {
        await updateDiscount(editingId, payload);
      } else {
        await createDiscount(payload);
      }
      resetForm();
      await refresh();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (discount: Discount): void => {
    setEditingId(discount.id);
    setDraft({
      name: discount.name,
      type: discount.type,
      value: discount.value,
      scope: discount.scope,
      isActive: discount.isActive,
    });
  };

  const remove = async (discount: Discount): Promise<void> => {
    if (!window.confirm(`Delete "${discount.name}"? It will be unassigned from any products.`)) return;
    setError(null);
    try {
      await deleteDiscount(discount.id);
      if (editingId === discount.id) resetForm();
      await refresh();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  const formatValue = (d: Pick<Discount, 'type' | 'value'>): string =>
    d.type === 'PERCENT' ? `${d.value}%` : formatMoney(d.value);

  return (
    <div className="space-y-6 p-8">
      <header>
        <h1 className="text-2xl font-bold">Discounts</h1>
        <p className="text-sm text-faint">
          Product discounts auto-apply when an item is added at the register. Bill discounts can be
          applied to a whole sale.
        </p>
      </header>

      {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[2fr_1fr]">
        <section className="card overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="th">Name</th>
                <th className="th">Scope</th>
                <th className="th text-right">Value</th>
                <th className="th">Status</th>
                <th className="th">Actions</th>
              </tr>
            </thead>
            <tbody>
              {discounts.map((discount) => (
                <tr key={discount.id} className="border-t border-line">
                  <td className="td font-semibold">{discount.name}</td>
                  <td className="td">
                    <span className="badge bg-hover text-body">{discount.scope}</span>
                  </td>
                  <td className="td text-right font-bold">{formatValue(discount)}</td>
                  <td className="td">
                    <span
                      className={`badge ${
                        discount.isActive ? 'bg-success-soft text-success' : 'bg-hover text-muted'
                      }`}
                    >
                      {discount.isActive ? 'ACTIVE' : 'OFF'}
                    </span>
                  </td>
                  <td className="td">
                    <div className="flex gap-2">
                      <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => startEdit(discount)}>
                        Edit
                      </button>
                      <button type="button" className="btn-danger !px-3 !py-1.5 text-xs" onClick={() => void remove(discount)}>
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {discounts.length === 0 && (
                <tr>
                  <td className="td text-faint" colSpan={5}>
                    No discounts yet — create one on the right.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        <section className="card space-y-4">
          <h2 className="text-lg font-bold">{editingId ? 'Edit discount' : 'New discount'}</h2>
          <form onSubmit={(e) => void submit(e)} className="space-y-3">
            <div>
              <label className="label">Name</label>
              <input
                className="input"
                placeholder="Happy Hour"
                value={draft.name}
                onChange={(e) => set({ name: e.target.value })}
                minLength={2}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Type</label>
                <select className="input" value={draft.type} onChange={(e) => set({ type: e.target.value as DiscountType })}>
                  <option value="PERCENT">Percent (%)</option>
                  <option value="FIXED">Fixed amount</option>
                </select>
              </div>
              <div>
                <label className="label">{draft.type === 'PERCENT' ? 'Percent' : 'Amount'}</label>
                <input
                  className="input"
                  type="number"
                  min={0}
                  step={draft.type === 'PERCENT' ? 1 : 0.01}
                  value={draft.value}
                  onChange={(e) => set({ value: e.target.value })}
                  required
                />
              </div>
            </div>
            <div>
              <label className="label">Scope</label>
              <select className="input" value={draft.scope} onChange={(e) => set({ scope: e.target.value as DiscountScope })}>
                <option value="PRODUCT">Product — attach to products</option>
                <option value="BILL">Bill — apply to a whole sale</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm text-muted">
              <input type="checkbox" checked={draft.isActive} onChange={(e) => set({ isActive: e.target.checked })} />
              Active
            </label>
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="btn-primary flex-1">
                {busy ? 'Saving…' : editingId ? 'Save changes' : 'Create discount'}
              </button>
              {editingId && (
                <button type="button" className="btn-ghost" onClick={resetForm}>
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
