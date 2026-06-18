import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatMoney } from '../lib/money';
import { apiErrorMessage } from '../services/api';
import {
  createCustomer,
  deleteCustomer,
  listCustomers,
  loyaltyBalance,
  purchaseHistory,
  redeemPoints,
} from '../services/customers.service';
import { useAuthStore } from '../stores/auth.store';
import type { ApiCustomer, ApiTransaction, LoyaltyBalance } from '../types';

export function Customers(): React.ReactElement {
  const [customers, setCustomers] = useState<ApiCustomer[]>([]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ApiCustomer | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (term: string): Promise<void> => {
    try {
      setCustomers(await listCustomers(term || undefined));
      setError(null);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    const handle = setTimeout(() => void refresh(search), 250);
    return () => clearTimeout(handle);
  }, [search, refresh]);

  return (
    <div className="grid h-full grid-cols-[380px_1fr]">
      <section className="flex min-h-0 flex-col border-r border-line p-5">
        <h1 className="mb-4 text-xl font-bold">Customers</h1>
        <input
          className="input mb-3"
          placeholder="Search name / phone / email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {error && <p className="mb-3 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
        <ul className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
          {customers.map((customer) => (
            <li key={customer.id}>
              <button
                type="button"
                onClick={() => setSelected(customer)}
                className={`w-full rounded-xl px-4 py-3 text-left transition-colors ${
                  selected?.id === customer.id ? 'bg-primary/20' : 'bg-ground hover:bg-hover'
                }`}
              >
                <p className="font-semibold">{customer.fullName}</p>
                <p className="text-xs text-faint">{customer.phone ?? customer.email ?? 'no contact'}</p>
              </button>
            </li>
          ))}
          {customers.length === 0 && <li className="text-sm text-faint">No customers found.</li>}
        </ul>
        <NewCustomerForm onCreated={(c) => { void refresh(search); setSelected(c); }} />
      </section>

      <section className="min-h-0 overflow-y-auto p-6">
        {selected ? (
          <CustomerProfile
            key={selected.id}
            customer={selected}
            onDeleted={() => {
              setSelected(null);
              void refresh(search);
            }}
          />
        ) : (
          <div className="mt-24 text-center text-faint">
            <p className="mb-2 text-4xl">👥</p>
            Select a customer to view loyalty and purchase history.
          </div>
        )}
      </section>
    </div>
  );
}

function NewCustomerForm({ onCreated }: { onCreated: (customer: ApiCustomer) => void }): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const customer = await createCustomer({
        fullName: fullName.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(phone.trim() ? { phone: phone.trim() } : {}),
      });
      setFullName('');
      setEmail('');
      setPhone('');
      setOpen(false);
      onCreated(customer);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button type="button" className="btn-primary mt-3" onClick={() => setOpen(true)}>
        ＋ New customer
      </button>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="mt-3 space-y-2 rounded-xl bg-ground p-3">
      <input className="input" placeholder="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} minLength={2} required />
      <input className="input" type="email" placeholder="Email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input className="input" placeholder="Phone (optional)" value={phone} onChange={(e) => setPhone(e.target.value)} />
      {error && <p className="text-xs text-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="btn-primary flex-1">Save</button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

function CustomerProfile({
  customer,
  onDeleted,
}: {
  customer: ApiCustomer;
  onDeleted: () => void;
}): React.ReactElement {
  const role = useAuthStore((s) => s.user?.role);
  const [balance, setBalance] = useState<LoyaltyBalance | null>(null);
  const [history, setHistory] = useState<ApiTransaction[]>([]);
  const [redeemAmount, setRedeemAmount] = useState('');
  const [redeemNote, setRedeemNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (): Promise<void> => {
    try {
      const [loyalty, transactions] = await Promise.all([
        loyaltyBalance(customer.id),
        purchaseHistory(customer.id),
      ]);
      setBalance(loyalty);
      setHistory(transactions);
      setError(null);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }, [customer.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const redeem = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const points = Number(redeemAmount);
    if (!Number.isInteger(points) || points < 1) {
      setError('Points must be a positive whole number');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await redeemPoints(customer.id, points, redeemNote.trim() || undefined);
      setBalance(result.balance);
      setRedeemAmount('');
      setRedeemNote('');
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (): Promise<void> => {
    if (!window.confirm(`Delete ${customer.fullName}? This is audited and permanent.`)) return;
    try {
      await deleteCustomer(customer.id);
      onDeleted();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex items-start justify-between">
        <div>
          <h2 className="text-2xl font-bold">{customer.fullName}</h2>
          <p className="text-sm text-faint">
            {customer.email ?? 'no email'} · {customer.phone ?? 'no phone'} · since{' '}
            {new Date(customer.createdAt).toLocaleDateString()}
          </p>
        </div>
        {(role === 'OWNER' || role === 'MANAGER') && (
          <button type="button" className="btn-danger !px-3 !py-2 text-xs" onClick={() => void remove()}>
            Delete
          </button>
        )}
      </header>

      {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      <div className="grid grid-cols-4 gap-4">
        <Stat label="Points balance" value={balance ? String(balance.pointsBalance) : '…'} accent />
        <Stat label="Lifetime spend" value={balance ? formatMoney(balance.lifetimeSpend) : '…'} />
        <Stat label="Points earned" value={balance ? String(balance.pointsEarned) : '…'} />
        <Stat label="Points redeemed" value={balance ? String(balance.pointsRedeemed) : '…'} />
      </div>

      <form onSubmit={(e) => void redeem(e)} className="card flex items-end gap-3">
        <div className="w-40">
          <label className="label" htmlFor="redeem">Redeem points</label>
          <input
            id="redeem"
            type="number"
            min={1}
            step={1}
            className="input"
            value={redeemAmount}
            onChange={(e) => setRedeemAmount(e.target.value)}
            placeholder="100"
            required
          />
        </div>
        <div className="flex-1">
          <label className="label" htmlFor="redeemNote">Note</label>
          <input
            id="redeemNote"
            className="input"
            value={redeemNote}
            onChange={(e) => setRedeemNote(e.target.value)}
            placeholder="Redeemed for free coffee"
          />
        </div>
        <button type="submit" disabled={busy || !balance || balance.pointsBalance < 1} className="btn-primary">
          Redeem
        </button>
      </form>

      <section className="card">
        <h3 className="mb-3 text-lg font-bold">Purchase history</h3>
        <table className="w-full">
          <thead>
            <tr>
              <th className="th">Date</th>
              <th className="th">Items</th>
              <th className="th">Status</th>
              <th className="th text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {history.map((tx) => (
              <tr key={tx.id} className="border-t border-line">
                <td className="td text-muted">{new Date(tx.createdAt).toLocaleString()}</td>
                <td className="td">{tx.lineItems.reduce((sum, item) => sum + item.qty, 0)} items</td>
                <td className="td">
                  <span className="badge bg-hover text-muted">{tx.status}</span>
                </td>
                <td className="td text-right font-bold">{formatMoney(tx.total)}</td>
              </tr>
            ))}
            {history.length === 0 && (
              <tr>
                <td className="td text-faint" colSpan={4}>No purchases yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }): React.ReactElement {
  return (
    <div className="card">
      <p className="text-xs font-semibold uppercase tracking-wider text-faint">{label}</p>
      <p className={`mt-1 text-2xl font-black ${accent ? 'text-primary' : ''}`}>{value}</p>
    </div>
  );
}
