import { useEffect, useMemo, useState } from 'react';
import { applyBillDiscount, computeCartTotals, formatMoney, round2 } from '../lib/money';
import { apiErrorMessage } from '../services/api';
import {
  checkoutCard,
  checkoutCash,
  checkoutTender,
  type CheckoutReceipt,
} from '../services/checkout.service';
import { loyaltyBalance } from '../services/customers.service';
import { lookupGiftCard } from '../services/gift-cards.service';
import { useAuthStore } from '../stores/auth.store';
import { useCartStore } from '../stores/cart.store';
import { useNetworkStore } from '../stores/network.store';
import { syncWorker } from '../services/sync-worker';
import type { GiftCard, PaymentMethod, Tender } from '../types';

const METHODS: { value: PaymentMethod; label: string; icon: string; offline: boolean }[] = [
  { value: 'CASH', label: 'Cash', icon: '💵', offline: true },
  { value: 'VISA', label: 'Visa', icon: '💳', offline: false },
  { value: 'MASTERCARD', label: 'Mastercard', icon: '💳', offline: false },
  { value: 'BANK_TRANSFER', label: 'Bank transfer', icon: '🏦', offline: false },
  { value: 'GIFT_CARD', label: 'Gift card', icon: '🎁', offline: false },
  { value: 'LOYALTY', label: 'Loyalty points', icon: '⭐', offline: false },
  { value: 'CARD_TERMINAL', label: 'Stripe terminal', icon: '📟', offline: false },
];

const METHOD_LABEL: Record<PaymentMethod, string> = Object.fromEntries(
  METHODS.map((m) => [m.value, m.label]),
) as Record<PaymentMethod, string>;

type CardStage = 'CHECKOUT' | 'TOKEN' | 'INTENT' | 'CONFIRM';
const STAGE_LABEL: Record<CardStage, string> = {
  CHECKOUT: 'Creating transaction…',
  TOKEN: 'Connecting to terminal…',
  INTENT: 'Registering payment intent…',
  CONFIRM: 'Confirming with card reader…',
};

export function PaymentModal({
  onClose,
  onCompleted,
}: {
  onClose: () => void;
  onCompleted: (receipt: CheckoutReceipt) => void;
}): React.ReactElement {
  const lines = useCartStore((s) => s.lines);
  const billDiscount = useCartStore((s) => s.billDiscount);
  const customer = useCartStore((s) => s.customer);
  const effectiveLines = useMemo(() => applyBillDiscount(lines, billDiscount), [lines, billDiscount]);
  const totals = useMemo(() => computeCartTotals(effectiveLines), [effectiveLines]);
  const user = useAuthStore((s) => s.user);
  const config = useAuthStore((s) => s.config);
  const online = useNetworkStore((s) => s.online);
  // Loyalty redeem rate comes from the server (env) so it can never drift.
  const REDEEM_POINTS_PER_CURRENCY = config?.loyaltyRedeemPointsPerCurrency ?? 100;

  const [tenders, setTenders] = useState<Tender[]>([]);
  const paid = useMemo(() => round2(tenders.reduce((s, t) => s + t.amount, 0)), [tenders]);
  const remaining = round2(totals.total - paid);

  // ---- editor state ----
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [amount, setAmount] = useState<string>(totals.total.toFixed(2));
  const [cashReceived, setCashReceived] = useState<string>(totals.total.toFixed(2));
  const [giftCode, setGiftCode] = useState('');
  const [giftCard, setGiftCard] = useState<GiftCard | null>(null);
  const [loyaltyPoints, setLoyaltyPoints] = useState<number | null>(null);

  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<CardStage | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Pull the attached customer's live loyalty balance for the loyalty tender.
  useEffect(() => {
    if (!customer || !online) {
      setLoyaltyPoints(null);
      return;
    }
    let cancelled = false;
    loyaltyBalance(customer.id)
      .then((b) => !cancelled && setLoyaltyPoints(b.pointsBalance))
      .catch(() => !cancelled && setLoyaltyPoints(customer.loyalty_points));
    return () => {
      cancelled = true;
    };
  }, [customer, online]);

  // Whenever the method or remaining changes, reset the editor's default amount.
  useEffect(() => {
    const cap =
      method === 'GIFT_CARD'
        ? giftCard
          ? Math.min(remaining, Number(giftCard.balance))
          : 0
        : method === 'LOYALTY'
          ? loyaltyPoints !== null
            ? Math.min(remaining, round2(loyaltyPoints / REDEEM_POINTS_PER_CURRENCY))
            : 0
          : method === 'CARD_TERMINAL'
            ? totals.total
            : remaining;
    const next = Math.max(round2(cap), 0);
    setAmount(next.toFixed(2));
    setCashReceived(next.toFixed(2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [method, remaining, giftCard, loyaltyPoints]);

  const amountNum = round2(Number(amount) || 0);
  const cashNum = round2(Number(cashReceived) || 0);

  const checkGiftCard = async (): Promise<void> => {
    setError(null);
    try {
      const card = await lookupGiftCard(giftCode.trim());
      if (!card.isActive) throw new Error('Gift card is inactive');
      setGiftCard(card);
    } catch (err) {
      setGiftCard(null);
      setError(apiErrorMessage(err));
    }
  };

  const addTender = (): void => {
    setError(null);
    if (amountNum <= 0) return setError('Enter an amount greater than zero.');
    if (method === 'CARD_TERMINAL') {
      if (tenders.length > 0) return setError('Stripe terminal cannot be combined with other tenders.');
      if (amountNum !== totals.total) return setError('Stripe terminal must cover the full total.');
    } else if (amountNum > remaining + 0.001) {
      return setError(`Amount exceeds the remaining ${formatMoney(remaining)}.`);
    }

    const tender: Tender = { method, amount: amountNum };

    if (method === 'CASH') {
      if (cashNum < amountNum) return setError('Cash received is less than the cash amount.');
      tender.cashReceived = cashNum;
    } else if (method === 'GIFT_CARD') {
      if (!giftCard) return setError('Look up the gift card first.');
      if (Number(giftCard.balance) < amountNum) return setError('Gift card balance is too low.');
      tender.giftCardCode = giftCard.code;
    } else if (method === 'LOYALTY') {
      if (!customer) return setError('Attach a customer to pay with loyalty points.');
      const needed = Math.ceil(amountNum * REDEEM_POINTS_PER_CURRENCY);
      if ((loyaltyPoints ?? 0) < needed) return setError('Not enough loyalty points.');
    }

    setTenders((t) => [...t, tender]);
    setGiftCode('');
    setGiftCard(null);
    if (method !== 'CASH') setMethod('CASH');
  };

  const removeTender = (index: number): void => setTenders((t) => t.filter((_, i) => i !== index));

  const onlineOnly = useMemo(() => tenders.some((t) => t.method !== 'CASH'), [tenders]);

  const complete = async (): Promise<void> => {
    if (!user) return;
    if (tenders.length === 0) return setError('Add at least one payment.');
    if (Math.abs(remaining) > 0.001) return setError('The tenders do not cover the total yet.');
    if (onlineOnly && !online) return setError('These payment methods need a connection.');

    setBusy(true);
    setError(null);
    try {
      const request = {
        lines: effectiveLines,
        employeeId: user.id,
        tenantId: user.tenantId,
        customerId: customer?.id ?? null,
        tenders,
      } as const;

      let receipt: CheckoutReceipt;
      if (tenders.length === 1 && tenders[0].method === 'CASH') {
        receipt = await checkoutCash(request);
        void syncWorker.flush();
      } else if (tenders.length === 1 && tenders[0].method === 'CARD_TERMINAL') {
        receipt = await checkoutCard(request, setStage);
      } else {
        receipt = await checkoutTender(request);
      }
      onCompleted(receipt);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
      setStage(null);
    }
  };

  const covered = Math.abs(remaining) <= 0.001 && tenders.length > 0;
  const methodOffline = METHODS.find((m) => m.value === method)?.offline ?? false;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-6">
      <div className="card max-h-[92vh] w-full max-w-lg space-y-4 overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Take payment</h2>
          <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={onClose} disabled={busy}>
            ✕
          </button>
        </div>

        <div className="rounded-xl bg-ground p-4 text-center">
          <p className="text-4xl font-black text-primary">{formatMoney(totals.total)}</p>
          <p className={`mt-1 text-sm font-semibold ${covered ? 'text-success' : 'text-warning'}`}>
            {covered ? '✓ Fully covered' : `Remaining ${formatMoney(remaining)}`}
          </p>
        </div>

        {tenders.length > 0 && (
          <ul className="space-y-1.5">
            {tenders.map((t, i) => (
              <li key={i} className="flex items-center justify-between rounded-xl bg-ground px-4 py-2 text-sm">
                <span>
                  {METHOD_LABEL[t.method]}
                  {t.cashReceived !== undefined && (
                    <span className="ml-2 text-xs text-faint">
                      tendered {formatMoney(t.cashReceived)} · change {formatMoney(round2(t.cashReceived - t.amount))}
                    </span>
                  )}
                  {t.giftCardCode && <span className="ml-2 font-mono text-xs text-faint">{t.giftCardCode}</span>}
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-bold">{formatMoney(t.amount)}</span>
                  <button type="button" className="text-danger" onClick={() => removeTender(i)} disabled={busy}>
                    ✕
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}

        {!covered && (
          <div className="space-y-3 border-t border-line pt-4">
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {METHODS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  disabled={!m.offline && !online}
                  onClick={() => setMethod(m.value)}
                  className={`rounded-xl border p-2 text-center text-xs font-bold disabled:opacity-40 ${
                    method === m.value ? 'border-primary bg-primary/10 text-primary' : 'border-line'
                  }`}
                >
                  <span className="block text-base">{m.icon}</span>
                  {m.label}
                </button>
              ))}
            </div>

            {!methodOffline && !online && (
              <p className="rounded-xl bg-danger-soft px-4 py-2 text-xs text-danger">
                {METHOD_LABEL[method]} needs a connection — you are offline.
              </p>
            )}

            {method === 'GIFT_CARD' && (
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="label">Gift card code</label>
                  <input
                    className="input font-mono"
                    value={giftCode}
                    onChange={(e) => setGiftCode(e.target.value)}
                    placeholder="GC-XXXXXXXX"
                    data-allow-scanner
                  />
                </div>
                <button type="button" className="btn-ghost" onClick={() => void checkGiftCard()}>
                  Check
                </button>
              </div>
            )}
            {method === 'GIFT_CARD' && giftCard && (
              <p className="text-xs text-success">Balance available: {formatMoney(giftCard.balance)}</p>
            )}

            {method === 'LOYALTY' && (
              <p className="text-xs text-muted">
                {customer
                  ? `${customer.name} has ${loyaltyPoints ?? '…'} points ≈ ${formatMoney(
                      (loyaltyPoints ?? 0) / REDEEM_POINTS_PER_CURRENCY,
                    )}`
                  : 'Attach a customer on the cart to pay with loyalty points.'}
              </p>
            )}

            <div className={method === 'CASH' ? 'grid grid-cols-2 gap-3' : ''}>
              <div>
                <label className="label">Amount</label>
                <input
                  className="input text-lg font-bold"
                  type="number"
                  min={0}
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  disabled={method === 'CARD_TERMINAL'}
                  data-allow-scanner
                />
              </div>
              {method === 'CASH' && (
                <div>
                  <label className="label">Cash received</label>
                  <input
                    className="input text-lg font-bold"
                    type="number"
                    min={0}
                    step="0.01"
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    data-allow-scanner
                  />
                </div>
              )}
            </div>
            {method === 'CASH' && cashNum > amountNum && (
              <p className="text-sm text-success">Change: {formatMoney(round2(cashNum - amountNum))}</p>
            )}

            <button
              type="button"
              className="btn-ghost w-full"
              disabled={!methodOffline && !online}
              onClick={addTender}
            >
              ＋ Add {METHOD_LABEL[method]} {formatMoney(amountNum)}
            </button>
          </div>
        )}

        {method === 'CARD_TERMINAL' && stage && (
          <p className="rounded-xl bg-primary/10 px-4 py-3 text-center text-sm text-primary">
            {STAGE_LABEL[stage]}
          </p>
        )}
        {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

        <button
          type="button"
          className="btn-success w-full text-lg"
          disabled={busy || !covered || (onlineOnly && !online)}
          onClick={() => void complete()}
        >
          {busy ? 'Processing…' : `Complete sale · ${formatMoney(totals.total)}`}
        </button>
      </div>
    </div>
  );
}
