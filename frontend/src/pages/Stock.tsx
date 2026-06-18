import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { formatMoney } from '../lib/money';
import { apiErrorMessage } from '../services/api';
import { createProduct, pullCatalog } from '../services/catalog.service';
import {
  addStock,
  createTransfer,
  getLocationStock,
  listLocations,
  listTransfers,
} from '../services/locations.service';
import type { Location, LocationStockRow, StockTransfer } from '../types';

export function Stock(): React.ReactElement {
  const [locations, setLocations] = useState<Location[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [rows, setRows] = useState<LocationStockRow[]>([]);
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [addingTo, setAddingTo] = useState<LocationStockRow | null>(null);
  const [newProduct, setNewProduct] = useState(false);
  const [transferring, setTransferring] = useState(false);

  const selected = locations.find((l) => l.id === selectedId) ?? null;

  const loadLocations = useCallback(async (): Promise<void> => {
    try {
      const locs = await listLocations();
      setLocations(locs);
      setSelectedId((cur) => cur || locs[0]?.id || '');
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }, []);

  const loadStock = useCallback(async (locationId: string): Promise<void> => {
    if (!locationId) return;
    try {
      const [stock, history] = await Promise.all([getLocationStock(locationId), listTransfers()]);
      setRows(stock);
      setTransfers(history);
      setError(null);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    void loadLocations();
  }, [loadLocations]);

  useEffect(() => {
    if (selectedId) void loadStock(selectedId);
  }, [selectedId, loadStock]);

  const afterChange = async (): Promise<void> => {
    await loadStock(selectedId);
    void pullCatalog().catch(() => undefined); // keep the register mirror fresh
  };

  const nameOf = (id: string): string => locations.find((l) => l.id === id)?.name ?? '—';

  return (
    <div className="space-y-6 p-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Stock by location</h1>
          <p className="text-sm text-faint">
            Receive goods into a warehouse, then transfer them to branches to sell.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <div>
            <label className="label">Location</label>
            <select className="input" value={selectedId} onChange={(e) => setSelectedId(e.target.value)}>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.type === 'WAREHOUSE' ? '🏬' : '🏢'} {l.name}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn-ghost" onClick={() => setNewProduct(true)}>
            ＋ New product
          </button>
          <button type="button" className="btn-primary" disabled={!selected} onClick={() => setTransferring(true)}>
            ⇄ Transfer stock
          </button>
        </div>
      </header>

      {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      <section className="card overflow-x-auto">
        <h2 className="mb-3 text-lg font-bold">
          {selected ? `${selected.name} stock` : 'Stock'}
        </h2>
        <table className="w-full">
          <thead>
            <tr>
              <th className="th">SKU</th>
              <th className="th">Product</th>
              <th className="th text-right">Price</th>
              <th className="th text-right">On hand</th>
              <th className="th">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const low = row.qty <= row.lowStockThreshold;
              return (
                <tr key={row.productId} className="border-t border-line">
                  <td className="td font-mono text-xs">{row.sku}</td>
                  <td className="td font-semibold">{row.name}</td>
                  <td className="td text-right">{formatMoney(row.price)}</td>
                  <td className="td text-right">
                    <span className={`badge ${low ? 'bg-warning-soft text-warning' : 'bg-hover text-muted'}`}>
                      {row.qty}
                    </span>
                  </td>
                  <td className="td">
                    <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => setAddingTo(row)}>
                      Receive / adjust
                    </button>
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td className="td text-faint" colSpan={5}>
                  No products yet — add one with “New product”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="card overflow-x-auto">
        <h2 className="mb-3 text-lg font-bold">Recent transfers</h2>
        <table className="w-full">
          <thead>
            <tr>
              <th className="th">When</th>
              <th className="th">From → To</th>
              <th className="th">Items</th>
              <th className="th">Note</th>
            </tr>
          </thead>
          <tbody>
            {transfers.map((t) => (
              <tr key={t.id} className="border-t border-line align-top">
                <td className="td whitespace-nowrap text-muted">{new Date(t.createdAt).toLocaleString()}</td>
                <td className="td">
                  {t.fromLocation?.name ?? nameOf(t.fromLocationId)} → {t.toLocation?.name ?? nameOf(t.toLocationId)}
                </td>
                <td className="td">
                  {t.items.map((i) => (
                    <span key={i.id} className="mr-2 inline-block">
                      {i.product?.name ?? i.productId} ×{i.qty}
                    </span>
                  ))}
                </td>
                <td className="td text-muted">{t.note ?? '—'}</td>
              </tr>
            ))}
            {transfers.length === 0 && (
              <tr>
                <td className="td text-faint" colSpan={4}>
                  No transfers yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {addingTo && selected && (
        <AddStockModal
          location={selected}
          row={addingTo}
          onClose={() => setAddingTo(null)}
          onSaved={() => {
            setAddingTo(null);
            void afterChange();
          }}
        />
      )}

      {newProduct && (
        <NewProductModal
          location={selected}
          onClose={() => setNewProduct(false)}
          onSaved={() => {
            setNewProduct(false);
            void afterChange();
          }}
        />
      )}

      {transferring && selected && (
        <TransferModal
          source={selected}
          locations={locations}
          rows={rows}
          onClose={() => setTransferring(false)}
          onSaved={() => {
            setTransferring(false);
            void afterChange();
          }}
        />
      )}
    </div>
  );
}

function AddStockModal({
  location,
  row,
  onClose,
  onSaved,
}: {
  location: Location;
  row: LocationStockRow;
  onClose: () => void;
  onSaved: () => void;
}): React.ReactElement {
  const [changeQty, setChangeQty] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const qty = Number(changeQty);
    if (!Number.isInteger(qty) || qty === 0) {
      setError('Enter a non-zero whole number (negative removes stock).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await addStock(location.id, { productId: row.productId, changeQty: qty, note: note.trim() || undefined });
      onSaved();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell title={`Receive — ${row.name}`} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <p className="text-sm text-muted">
          {location.name} — currently <span className="font-bold text-body">{row.qty}</span> on hand
        </p>
        <div>
          <label className="label">Change (+ receive / − remove)</label>
          <input
            className="input"
            type="number"
            step={1}
            value={changeQty}
            onChange={(e) => setChangeQty(e.target.value)}
            placeholder="+100"
            autoFocus
            required
          />
        </div>
        <div>
          <label className="label">Note</label>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Supplier delivery" />
        </div>
        {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
        <button type="submit" disabled={busy} className="btn-primary w-full">
          {busy ? 'Saving…' : 'Apply'}
        </button>
      </form>
    </ModalShell>
  );
}

function NewProductModal({
  location,
  onClose,
  onSaved,
}: {
  location: Location | null;
  onClose: () => void;
  onSaved: () => void;
}): React.ReactElement {
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [taxRate, setTaxRate] = useState('0');
  const [openingQty, setOpeningQty] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const product = await createProduct({
        sku: sku.trim(),
        name: name.trim(),
        price: Number(price),
        taxRate: Number(taxRate),
        stockQty: 0,
      });
      const opening = Number(openingQty);
      if (location && opening > 0) {
        await addStock(location.id, { productId: product.id, changeQty: opening, note: 'Opening stock' });
      }
      onSaved();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell title="New product" onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">SKU / barcode</label>
            <input className="input font-mono" value={sku} onChange={(e) => setSku(e.target.value)} required data-allow-scanner />
          </div>
          <div>
            <label className="label">Name</label>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div>
            <label className="label">Price</label>
            <input className="input" type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} required />
          </div>
          <div>
            <label className="label">Tax rate (0.08 = 8%)</label>
            <input className="input" type="number" min={0} max={1} step="0.0001" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} />
          </div>
          <div className="col-span-2">
            <label className="label">
              Opening stock {location ? `at ${location.name}` : '(no location selected)'}
            </label>
            <input
              className="input"
              type="number"
              min={0}
              step={1}
              value={openingQty}
              onChange={(e) => setOpeningQty(e.target.value)}
              disabled={!location}
            />
          </div>
        </div>
        {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
        <button type="submit" disabled={busy} className="btn-primary w-full">
          {busy ? 'Saving…' : 'Create product'}
        </button>
      </form>
    </ModalShell>
  );
}

function TransferModal({
  source,
  locations,
  rows,
  onClose,
  onSaved,
}: {
  source: Location;
  locations: Location[];
  rows: LocationStockRow[];
  onClose: () => void;
  onSaved: () => void;
}): React.ReactElement {
  const destinations = useMemo(() => locations.filter((l) => l.id !== source.id), [locations, source.id]);
  const [toLocationId, setToLocationId] = useState<string>(destinations[0]?.id ?? '');
  const [note, setNote] = useState('');
  const [qtyById, setQtyById] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const available = rows.filter((r) => r.qty > 0);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const items = Object.entries(qtyById)
      .map(([productId, v]) => ({ productId, qty: Number(v) }))
      .filter((i) => Number.isInteger(i.qty) && i.qty > 0);
    if (!toLocationId) {
      setError('Choose a destination location.');
      return;
    }
    if (items.length === 0) {
      setError('Enter a quantity for at least one product.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createTransfer({ fromLocationId: source.id, toLocationId, note: note.trim() || undefined, items });
      onSaved();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell title={`Transfer from ${source.name}`} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <div>
          <label className="label">Destination</label>
          <select className="input" value={toLocationId} onChange={(e) => setToLocationId(e.target.value)}>
            {destinations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.type === 'WAREHOUSE' ? '🏬' : '🏢'} {l.name}
              </option>
            ))}
          </select>
        </div>
        <div className="max-h-64 space-y-2 overflow-y-auto">
          {available.map((row) => (
            <div key={row.productId} className="flex items-center gap-3 rounded-xl bg-ground px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{row.name}</p>
                <p className="text-xs text-faint">available {row.qty}</p>
              </div>
              <input
                className="input !w-24 !py-1.5 text-sm"
                type="number"
                min={0}
                max={row.qty}
                step={1}
                placeholder="0"
                value={qtyById[row.productId] ?? ''}
                onChange={(e) => setQtyById((m) => ({ ...m, [row.productId]: e.target.value }))}
              />
            </div>
          ))}
          {available.length === 0 && <p className="text-sm text-faint">No stock available to transfer here.</p>}
        </div>
        <div>
          <label className="label">Note</label>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Restock branch" />
        </div>
        {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
        <button type="submit" disabled={busy} className="btn-primary w-full">
          {busy ? 'Transferring…' : 'Transfer stock'}
        </button>
      </form>
    </ModalShell>
  );
}

function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-6">
      <div className="card max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={onClose}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
