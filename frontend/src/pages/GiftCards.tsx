import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatMoney } from '../lib/money';
import { apiErrorMessage } from '../services/api';
import {
  deactivateGiftCard,
  issueGiftCard,
  listGiftCards,
  topUpGiftCard,
} from '../services/gift-cards.service';
import type { GiftCard } from '../types';

export function GiftCards(): React.ReactElement {
  const [cards, setCards] = useState<GiftCard[]>([]);
  const [amount, setAmount] = useState('25');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<GiftCard | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setCards(await listGiftCards());
      setError(null);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const issue = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const card = await issueGiftCard({ amount: Number(amount), ...(code.trim() ? { code: code.trim() } : {}) });
      setIssued(card);
      setCode('');
      await refresh();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const topUp = async (card: GiftCard): Promise<void> => {
    const value = window.prompt(`Add how much to ${card.code}?`, '10');
    if (!value) return;
    setError(null);
    try {
      await topUpGiftCard(card.id, Number(value));
      await refresh();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  const deactivate = async (card: GiftCard): Promise<void> => {
    if (!window.confirm(`Deactivate ${card.code}? It can no longer be redeemed.`)) return;
    setError(null);
    try {
      await deactivateGiftCard(card.id);
      await refresh();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  const outstanding = cards
    .filter((c) => c.isActive)
    .reduce((sum, c) => sum + Number(c.balance), 0);

  return (
    <div className="space-y-6 p-8">
      <header>
        <h1 className="text-2xl font-bold">Gift cards</h1>
        <p className="text-sm text-faint">
          Issue (sell) cards with a balance; customers redeem them as a payment method at the register.
        </p>
      </header>

      {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <Kpi label="Active cards" value={String(cards.filter((c) => c.isActive).length)} />
        <Kpi label="Outstanding balance" value={formatMoney(outstanding)} accent />
        <Kpi label="Total issued" value={String(cards.length)} />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[2fr_1fr]">
        <section className="card overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="th">Code</th>
                <th className="th text-right">Balance</th>
                <th className="th text-right">Initial</th>
                <th className="th">Status</th>
                <th className="th">Actions</th>
              </tr>
            </thead>
            <tbody>
              {cards.map((card) => (
                <tr key={card.id} className="border-t border-line">
                  <td className="td font-mono text-xs">{card.code}</td>
                  <td className="td text-right font-bold">{formatMoney(card.balance)}</td>
                  <td className="td text-right text-muted">{formatMoney(card.initialBalance)}</td>
                  <td className="td">
                    <span
                      className={`badge ${
                        card.isActive ? 'bg-success-soft text-success' : 'bg-hover text-muted'
                      }`}
                    >
                      {card.isActive ? 'ACTIVE' : 'OFF'}
                    </span>
                  </td>
                  <td className="td">
                    <div className="flex gap-2">
                      <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => void topUp(card)} disabled={!card.isActive}>
                        Top up
                      </button>
                      <button type="button" className="btn-danger !px-3 !py-1.5 text-xs" onClick={() => void deactivate(card)} disabled={!card.isActive}>
                        Deactivate
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {cards.length === 0 && (
                <tr>
                  <td className="td text-faint" colSpan={5}>
                    No gift cards issued yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        <section className="card space-y-4">
          <h2 className="text-lg font-bold">Issue a gift card</h2>
          {issued && (
            <div className="rounded-xl bg-success-soft px-4 py-3 text-sm">
              <p className="font-bold text-success">Issued {formatMoney(issued.balance)}</p>
              <code
                className="mt-1 block cursor-pointer font-mono text-primary"
                title="Click to copy"
                onClick={() => void navigator.clipboard.writeText(issued.code)}
              >
                {issued.code}
              </code>
            </div>
          )}
          <form onSubmit={(e) => void issue(e)} className="space-y-3">
            <div>
              <label className="label">Amount to load</label>
              <input
                className="input"
                type="number"
                min={0.01}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="label">Code (optional — auto-generated)</label>
              <input className="input font-mono" value={code} onChange={(e) => setCode(e.target.value)} placeholder="GC-XXXXXXXX" />
            </div>
            <button type="submit" disabled={busy} className="btn-primary w-full">
              {busy ? 'Issuing…' : 'Issue gift card'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

function Kpi({ label, value, accent }: { label: string; value: string; accent?: boolean }): React.ReactElement {
  return (
    <div className="card">
      <p className="text-xs font-semibold uppercase tracking-wider text-faint">{label}</p>
      <p className={`mt-1 text-2xl font-black ${accent ? 'text-primary' : ''}`}>{value}</p>
    </div>
  );
}
