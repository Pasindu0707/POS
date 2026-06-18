import { formatMoney } from '../lib/money';
import type { CheckoutReceipt } from '../services/checkout.service';
import { useAuthStore } from '../stores/auth.store';

/**
 * Thermal-receipt styled overlay shown the moment a checkout commits.
 * Monospace, 80mm-paper proportions, print-friendly via window.print().
 */
export function ReceiptOverlay({
  receipt,
  onClose,
}: {
  receipt: CheckoutReceipt;
  onClose: () => void;
}): React.ReactElement {
  const user = useAuthStore((s) => s.user);
  const tenant = useAuthStore((s) => s.tenant);
  const { transaction, lineItems, payments } = receipt;

  const METHOD_LABEL: Record<string, string> = {
    CASH: 'CASH',
    CARD_TERMINAL: 'CARD (TERMINAL)',
    VISA: 'VISA',
    MASTERCARD: 'MASTERCARD',
    BANK_TRANSFER: 'BANK TRANSFER',
    GIFT_CARD: 'GIFT CARD',
    LOYALTY: 'LOYALTY POINTS',
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-6">
      <div className="flex max-h-full w-[360px] flex-col">
        <div className="overflow-y-auto rounded-t-md bg-white px-6 py-6 font-mono text-[12px] leading-relaxed text-slate-900 shadow-2xl print:shadow-none">
          <div className="text-center">
            {tenant?.logo && (
              <img
                src={tenant.logo}
                alt={tenant.shopName}
                className="mx-auto mb-2 max-h-16 w-auto object-contain"
              />
            )}
            <p className="text-base font-black tracking-widest">{tenant?.shopName ?? 'RECEIPT'}</p>
            <p>{new Date(transaction.created_at).toLocaleString()}</p>
            <p className="mt-1 break-all text-[10px] text-slate-500">TX {transaction.id}</p>
          </div>

          <Divider />

          <table className="w-full">
            <tbody>
              {lineItems.map((item) => (
                <tr key={item.id} className="align-top">
                  <td className="pr-2">
                    {item.product_name}
                    <br />
                    <span className="text-[10px] text-slate-500">
                      {item.qty} × {formatMoney(item.unit_price_snapshot)}
                      {item.discount_snapshot > 0 && ` −${formatMoney(item.discount_snapshot)}`}
                    </span>
                  </td>
                  <td className="whitespace-nowrap text-right font-bold">{formatMoney(item.line_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <Divider />

          <Line label="SUBTOTAL" value={formatMoney(transaction.subtotal)} />
          {transaction.discount_total > 0 && (
            <Line label="DISCOUNTS" value={`−${formatMoney(transaction.discount_total)}`} />
          )}
          <Line label="TAX" value={formatMoney(transaction.tax_total)} />
          <p className="mt-1 flex justify-between text-sm font-black">
            <span>TOTAL</span>
            <span>{formatMoney(transaction.total)}</span>
          </p>

          <Divider />

          {payments.map((p, i) => (
            <div key={i}>
              <Line
                label={METHOD_LABEL[p.method] ?? p.method}
                value={formatMoney(p.cashReceived ?? p.amount)}
              />
              {p.changeGiven !== undefined && p.changeGiven > 0 && (
                <Line label="CHANGE" value={formatMoney(p.changeGiven)} />
              )}
            </div>
          ))}

          <Divider />

          <div className="text-center text-[10px] text-slate-500">
            <p>Served by {user?.fullName ?? 'cashier'}</p>
            <p>{transaction.synced ? 'settled online' : 'offline sale — will sync automatically'}</p>
            <p className="mt-2 text-[11px] font-bold text-slate-700">THANK YOU — COME AGAIN!</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded-b-md bg-card p-3 print:hidden">
          <button type="button" className="btn-ghost" onClick={() => window.print()}>
            🖨 Print
          </button>
          <button type="button" className="btn-primary" onClick={onClose}>
            New sale
          </button>
        </div>
      </div>
    </div>
  );
}

function Divider(): React.ReactElement {
  return <p className="my-2 overflow-hidden whitespace-nowrap text-slate-400">- - - - - - - - - - - - - - - - - - - - - -</p>;
}

function Line({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <p className="flex justify-between">
      <span>{label}</span>
      <span>{value}</span>
    </p>
  );
}
