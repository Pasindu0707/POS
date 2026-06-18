import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ReceiptOverlay } from '../components/ReceiptOverlay';
import { db } from '../db/pos-database';
import { formatMoney } from '../lib/money';
import { apiErrorMessage } from '../services/api';
import type { CheckoutReceipt } from '../services/checkout.service';
import { listCustomers } from '../services/customers.service';
import { getTransaction, listTransactions, updateTransactionCustomer } from '../services/sales.service';
import { useNetworkStore } from '../stores/network.store';
import type {
  ApiCustomer,
  ApiTransaction,
  LocalLineItem,
  LocalTransaction,
  ReceiptPayment,
} from '../types';

/** Rebuild a printable receipt from a stored server transaction. */
function apiTransactionToReceipt(tx: ApiTransaction): CheckoutReceipt {
  const transaction: LocalTransaction = {
    id: tx.id,
    employee_id: tx.employeeId,
    customer_id: tx.customerId,
    subtotal: Number(tx.subtotal),
    tax_total: Number(tx.taxTotal),
    discount_total: Number(tx.discountTotal),
    total: Number(tx.total),
    status: tx.status,
    payment_status: tx.paymentStatus,
    payment_method: tx.payments[0]?.method ?? 'CASH',
    cash_received: null,
    change_given: null,
    idempotency_key: '',
    created_at: tx.createdAt,
    synced: 1,
    tenant_id: '',
  };
  const lineItems: LocalLineItem[] = tx.lineItems.map((li) => ({
    id: li.id,
    transaction_id: tx.id,
    product_id: li.productId,
    product_name: li.product?.name ?? li.productId,
    product_sku: li.product?.sku ?? '',
    qty: li.qty,
    unit_price_snapshot: Number(li.unitPriceSnapshot),
    tax_rate_snapshot: Number(li.taxRateSnapshot),
    discount_snapshot: Number(li.discountSnapshot),
    line_total: Number(li.lineTotal),
  }));
  const payments: ReceiptPayment[] = tx.payments.map((p) => ({
    method: p.method,
    amount: Number(p.amount),
    cashReceived: p.cashReceived !== null ? Number(p.cashReceived) : undefined,
    changeGiven: p.changeGiven !== null ? Number(p.changeGiven) : undefined,
  }));
  return { transaction, lineItems, changeGiven: null, payments };
}

/**
 * Sales journal. Online it shows the server's authoritative transaction list;
 * it always surfaces locally-queued (unsynced) sales from IndexedDB so the
 * cashier can see offline activity that hasn't reached the backend yet.
 */
export function Transactions(): React.ReactElement {
  const online = useNetworkStore((s) => s.online);
  const [remote, setRemote] = useState<ApiTransaction[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [receipt, setReceipt] = useState<CheckoutReceipt | null>(null);
  const [editing, setEditing] = useState<ApiTransaction | null>(null);

  const reprint = async (id: string): Promise<void> => {
    setError(null);
    try {
      setReceipt(apiTransactionToReceipt(await getTransaction(id)));
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  const localUnsynced =
    useLiveQuery(
      () => db.local_transactions.where('synced').equals(0).reverse().sortBy('created_at'),
      [],
    ) ?? [];

  const refresh = useCallback(async (): Promise<void> => {
    if (!online) return;
    setLoading(true);
    try {
      setRemote(await listTransactions(100));
      setError(null);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [online]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <div className="space-y-6 p-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Sales journal</h1>
          <p className="text-sm text-faint">Server transactions + locally queued offline sales</p>
        </div>
        <button type="button" className="btn-ghost" disabled={!online || loading} onClick={() => void refresh()}>
          ↻ {loading ? 'Loading…' : 'Refresh'}
        </button>
      </header>

      {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      {localUnsynced.length > 0 && (
        <section className="card border-warning">
          <h2 className="mb-3 flex items-center gap-2 text-lg font-bold text-warning">
            ⏳ Awaiting sync ({localUnsynced.length})
          </h2>
          <LocalTable rows={localUnsynced} />
        </section>
      )}

      <section className="card overflow-x-auto">
        <h2 className="mb-3 text-lg font-bold">Settled ({remote.length})</h2>
        {!online && <p className="mb-3 text-sm text-faint">Offline — showing the last loaded snapshot.</p>}
        <table className="w-full">
          <thead>
            <tr>
              <th className="th">When</th>
              <th className="th">Source</th>
              <th className="th">Items</th>
              <th className="th">Payment</th>
              <th className="th">Status</th>
              <th className="th text-right">Total</th>
              <th className="th">Actions</th>
            </tr>
          </thead>
          <tbody>
            {remote.map((tx) => (
              <tr key={tx.id} className="border-t border-line">
                <td className="td text-muted">{new Date(tx.createdAt).toLocaleString()}</td>
                <td className="td">
                  <span className="badge bg-hover text-muted">{tx.source}</span>
                </td>
                <td className="td">{tx.lineItems.reduce((sum, item) => sum + item.qty, 0)}</td>
                <td className="td text-muted">{tx.payments.map((p) => p.method).join(', ') || '—'}</td>
                <td className="td">
                  <StatusBadge status={tx.status} paymentStatus={tx.paymentStatus} />
                </td>
                <td className="td text-right font-bold">{formatMoney(tx.total)}</td>
                <td className="td">
                  <div className="flex gap-2">
                    <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => void reprint(tx.id)}>
                      🖨 Receipt
                    </button>
                    <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => setEditing(tx)}>
                      Edit
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {remote.length === 0 && (
              <tr>
                <td className="td text-faint" colSpan={7}>No settled transactions loaded.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {receipt && <ReceiptOverlay receipt={receipt} onClose={() => setReceipt(null)} />}
      {editing && (
        <EditSaleModal
          transaction={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void refresh();
          }}
        />
      )}
    </div>
  );
}

function EditSaleModal({
  transaction,
  onClose,
  onSaved,
}: {
  transaction: ApiTransaction;
  onClose: () => void;
  onSaved: () => void;
}): React.ReactElement {
  const [term, setTerm] = useState('');
  const [matches, setMatches] = useState<ApiCustomer[]>([]);
  const [selected, setSelected] = useState<string | null>(transaction.customerId);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const search = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    try {
      setMatches(await listCustomers(term.trim() || undefined));
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  const save = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await updateTransactionCustomer(transaction.id, selected);
      onSaved();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-6">
      <div className="card max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Edit sale</h2>
          <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={onClose}>✕</button>
        </div>
        <p className="text-xs text-faint">
          Items, totals and payments are immutable. You can re-attach or detach the customer.
        </p>

        <div className="flex items-center justify-between rounded-xl bg-ground px-4 py-3 text-sm">
          <span className="text-muted">Attached customer</span>
          <span className="font-semibold">
            {selected
              ? matches.find((c) => c.id === selected)?.fullName ??
                transaction.customer?.fullName ??
                'Selected'
              : '— none —'}
          </span>
        </div>

        <form onSubmit={(e) => void search(e)} className="flex gap-2">
          <input
            className="input"
            placeholder="Search customers…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
          <button type="submit" className="btn-ghost">Search</button>
        </form>

        <ul className="max-h-48 space-y-1 overflow-y-auto">
          {selected && (
            <li>
              <button
                type="button"
                className="w-full rounded-lg bg-ground px-3 py-2 text-left text-sm text-danger hover:bg-hover"
                onClick={() => setSelected(null)}
              >
                Detach customer
              </button>
            </li>
          )}
          {matches.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className={`w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-hover ${
                  selected === c.id ? 'bg-primary/10 text-primary' : 'bg-ground'
                }`}
                onClick={() => setSelected(c.id)}
              >
                {c.fullName}
                <span className="ml-2 text-xs text-faint">{c.phone ?? c.email ?? ''}</span>
              </button>
            </li>
          ))}
        </ul>

        {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
        <button type="button" className="btn-primary w-full" disabled={busy} onClick={() => void save()}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </div>
  );
}

function LocalTable({ rows }: { rows: LocalTransaction[] }): React.ReactElement {
  return (
    <table className="w-full">
      <thead>
        <tr>
          <th className="th">When</th>
          <th className="th">Payment</th>
          <th className="th">Status</th>
          <th className="th text-right">Total</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((tx) => (
          <tr key={tx.id} className="border-t border-line">
            <td className="td text-muted">{new Date(tx.created_at).toLocaleString()}</td>
            <td className="td text-muted">{tx.payment_method}</td>
            <td className="td">
              <span className="badge bg-warning-soft text-warning">queued</span>
            </td>
            <td className="td text-right font-bold">{formatMoney(tx.total)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function StatusBadge({
  status,
  paymentStatus,
}: {
  status: string;
  paymentStatus: string;
}): React.ReactElement {
  const tone =
    status === 'COMPLETED' && paymentStatus === 'PAID'
      ? 'bg-success-soft text-success'
      : paymentStatus === 'PENDING'
        ? 'bg-warning-soft text-warning'
        : 'bg-hover text-muted';
  return (
    <span className={`badge ${tone}`}>
      {status}
      {paymentStatus !== 'PAID' && ` · ${paymentStatus}`}
    </span>
  );
}
