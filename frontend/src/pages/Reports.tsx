import { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatMoney } from '../lib/money';
import { apiErrorMessage } from '../services/api';
import { listTransfers } from '../services/locations.service';
import {
  dailySales,
  paymentMethods,
  salesByBranch,
  shiftSummaries,
  stockByLocation,
  taxLiabilities,
  topSkus,
} from '../services/reporting.service';
import type {
  BranchSalesRow,
  DailySalesReport,
  PaymentMethodRow,
  ShiftSummaryRow,
  StockByLocationRow,
  StockTransfer,
  TaxLiabilityRow,
  TopSkuRow,
} from '../types';

const METHOD_LABEL: Record<string, string> = {
  CASH: 'Cash',
  CARD_TERMINAL: 'Stripe terminal',
  VISA: 'Visa',
  MASTERCARD: 'Mastercard',
  BANK_TRANSFER: 'Bank transfer',
  GIFT_CARD: 'Gift card',
  LOYALTY: 'Loyalty points',
};

const todayIso = (): string => new Date().toISOString().slice(0, 10);
const daysAgoIso = (days: number): string =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

export function Reports(): React.ReactElement {
  const [date, setDate] = useState(todayIso());
  const [from, setFrom] = useState(daysAgoIso(30));
  const [to, setTo] = useState(todayIso());

  const [daily, setDaily] = useState<DailySalesReport | null>(null);
  const [shifts, setShifts] = useState<ShiftSummaryRow[]>([]);
  const [tax, setTax] = useState<TaxLiabilityRow[]>([]);
  const [skus, setSkus] = useState<TopSkuRow[]>([]);
  const [branches, setBranches] = useState<BranchSalesRow[]>([]);
  const [methods, setMethods] = useState<PaymentMethodRow[]>([]);
  const [stock, setStock] = useState<StockByLocationRow[]>([]);
  const [transfers, setTransfers] = useState<StockTransfer[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const [dailyData, shiftData, taxData, skuData, branchData, methodData, stockData, transferData] =
        await Promise.all([
          dailySales(date),
          shiftSummaries(from, to),
          taxLiabilities(from, to),
          topSkus(from, to, 8),
          salesByBranch(from, to),
          paymentMethods(from, to),
          stockByLocation(),
          listTransfers(),
        ]);
      setDaily(dailyData);
      setShifts(shiftData);
      setTax(taxData);
      setSkus(skuData);
      setBranches(branchData);
      setMethods(methodData);
      setStock(stockData);
      setTransfers(transferData);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [date, from, to]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const taxChartData = tax.map((row) => ({
    day: new Date(row.day).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    tax: Number(row.taxCollected),
  }));
  const skuChartData = skus.map((row) => ({ name: row.name, units: row.unitsSold }));
  const barColors = ['#0ea5e9', '#22c55e', '#a855f7', '#f59e0b', '#ef4444', '#14b8a6', '#ec4899', '#6366f1'];

  return (
    <div className="space-y-6 p-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Reports</h1>
          <p className="text-sm text-faint">Performance analytics across your store</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="label">Daily date</label>
            <input type="date" className="input !py-2" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label className="label">Range from</label>
            <input type="date" className="input !py-2" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div>
            <label className="label">to</label>
            <input type="date" className="input !py-2" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <button type="button" className="btn-ghost !py-2" disabled={loading} onClick={() => void refresh()}>
            ↻ {loading ? '…' : 'Run'}
          </button>
        </div>
      </header>

      {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      <section className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <Kpi label="Transactions" value={daily ? String(daily.transactionCount) : '…'} />
        <Kpi label="Gross sales" value={daily ? formatMoney(daily.grossSales) : '…'} accent />
        <Kpi label="Tax collected" value={daily ? formatMoney(daily.taxCollected) : '…'} />
        <Kpi label="Discounts" value={daily ? formatMoney(daily.discountsGiven) : '…'} />
        <Kpi label="Avg ticket" value={daily ? formatMoney(daily.avgTicket) : '…'} />
      </section>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="card">
          <h2 className="mb-4 text-lg font-bold">Tax liability over range</h2>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={taxChartData}>
              <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
              <XAxis dataKey="day" stroke="#64748b" fontSize={12} />
              <YAxis stroke="#64748b" fontSize={12} />
              <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: number) => formatMoney(v)} />
              <Line type="monotone" dataKey="tax" stroke="#0ea5e9" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </section>

        <section className="card">
          <h2 className="mb-4 text-lg font-bold">Top selling products (units)</h2>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={skuChartData} layout="vertical" margin={{ left: 24 }}>
              <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" />
              <XAxis type="number" stroke="#64748b" fontSize={12} />
              <YAxis type="category" dataKey="name" stroke="#64748b" fontSize={11} width={120} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="units" radius={[0, 4, 4, 0]}>
                {skuChartData.map((_, index) => (
                  <Cell key={index} fill={barColors[index % barColors.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="card overflow-x-auto">
          <h2 className="mb-4 text-lg font-bold">Sales by branch</h2>
          <table className="w-full">
            <thead>
              <tr>
                <th className="th">Branch</th>
                <th className="th text-right">Sales</th>
                <th className="th text-right">Avg ticket</th>
                <th className="th text-right">Revenue</th>
              </tr>
            </thead>
            <tbody>
              {branches.map((b) => (
                <tr key={b.branchId ?? 'none'} className="border-t border-line">
                  <td className="td font-semibold">{b.branchName}</td>
                  <td className="td text-right">{b.transactionCount}</td>
                  <td className="td text-right text-muted">{formatMoney(b.avgTicket)}</td>
                  <td className="td text-right font-bold">{formatMoney(b.revenue)}</td>
                </tr>
              ))}
              {branches.length === 0 && (
                <tr>
                  <td className="td text-faint" colSpan={4}>No sales in range.</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        <section className="card overflow-x-auto">
          <h2 className="mb-4 text-lg font-bold">Payment methods</h2>
          <table className="w-full">
            <thead>
              <tr>
                <th className="th">Method</th>
                <th className="th text-right">Count</th>
                <th className="th text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {methods.map((m) => (
                <tr key={m.method} className="border-t border-line">
                  <td className="td font-semibold">{METHOD_LABEL[m.method] ?? m.method}</td>
                  <td className="td text-right">{m.paymentCount}</td>
                  <td className="td text-right font-bold">{formatMoney(m.total)}</td>
                </tr>
              ))}
              {methods.length === 0 && (
                <tr>
                  <td className="td text-faint" colSpan={3}>No settled payments in range.</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="card overflow-x-auto">
          <h2 className="mb-4 text-lg font-bold">Stock on hand by location</h2>
          <table className="w-full">
            <thead>
              <tr>
                <th className="th">Location</th>
                <th className="th text-right">Units</th>
                <th className="th text-right">Low stock</th>
                <th className="th text-right">Stock value</th>
              </tr>
            </thead>
            <tbody>
              {stock.map((s) => (
                <tr key={s.locationId} className="border-t border-line">
                  <td className="td font-semibold">
                    {s.locationType === 'WAREHOUSE' ? '🏬' : '🏢'} {s.locationName}
                  </td>
                  <td className="td text-right">{s.units}</td>
                  <td className="td text-right">
                    {s.lowStockItems > 0 ? (
                      <span className="badge bg-warning-soft text-warning">{s.lowStockItems}</span>
                    ) : (
                      <span className="text-faint">0</span>
                    )}
                  </td>
                  <td className="td text-right font-bold">{formatMoney(s.stockValue)}</td>
                </tr>
              ))}
              {stock.length === 0 && (
                <tr>
                  <td className="td text-faint" colSpan={4}>No locations yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        <section className="card overflow-x-auto">
          <h2 className="mb-4 text-lg font-bold">Recent stock transfers</h2>
          <table className="w-full">
            <thead>
              <tr>
                <th className="th">When</th>
                <th className="th">From → To</th>
                <th className="th text-right">Items</th>
              </tr>
            </thead>
            <tbody>
              {transfers.map((t) => (
                <tr key={t.id} className="border-t border-line">
                  <td className="td whitespace-nowrap text-muted">{new Date(t.createdAt).toLocaleDateString()}</td>
                  <td className="td">
                    {t.fromLocation?.name ?? '—'} → {t.toLocation?.name ?? '—'}
                  </td>
                  <td className="td text-right">{t.items.reduce((sum, i) => sum + i.qty, 0)}</td>
                </tr>
              ))}
              {transfers.length === 0 && (
                <tr>
                  <td className="td text-faint" colSpan={3}>No transfers yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <section className="card overflow-x-auto">
          <h2 className="mb-4 text-lg font-bold">Shift summaries</h2>
          <table className="w-full">
            <thead>
              <tr>
                <th className="th">Employee</th>
                <th className="th">Clock in</th>
                <th className="th text-right">Sales</th>
                <th className="th text-right">Revenue</th>
              </tr>
            </thead>
            <tbody>
              {shifts.map((shift) => (
                <tr key={shift.shiftId} className="border-t border-line">
                  <td className="td font-semibold">{shift.employeeName}</td>
                  <td className="td text-muted">{new Date(shift.clockIn).toLocaleString()}</td>
                  <td className="td text-right">{shift.transactionCount}</td>
                  <td className="td text-right font-bold">{formatMoney(shift.revenue)}</td>
                </tr>
              ))}
              {shifts.length === 0 && (
                <tr>
                  <td className="td text-faint" colSpan={4}>No shifts in range.</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        <section className="card overflow-x-auto">
          <h2 className="mb-4 text-lg font-bold">Top SKUs detail</h2>
          <table className="w-full">
            <thead>
              <tr>
                <th className="th">SKU</th>
                <th className="th">Product</th>
                <th className="th text-right">Units</th>
                <th className="th text-right">Revenue</th>
              </tr>
            </thead>
            <tbody>
              {skus.map((sku) => (
                <tr key={sku.sku} className="border-t border-line">
                  <td className="td font-mono text-xs">{sku.sku}</td>
                  <td className="td font-semibold">{sku.name}</td>
                  <td className="td text-right">{sku.unitsSold}</td>
                  <td className="td text-right font-bold">{formatMoney(sku.revenue)}</td>
                </tr>
              ))}
              {skus.length === 0 && (
                <tr>
                  <td className="td text-faint" colSpan={4}>No sales in range.</td>
                </tr>
              )}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}

const TOOLTIP_STYLE = {
  backgroundColor: '#0f172a',
  border: '1px solid #1e293b',
  borderRadius: '0.75rem',
  color: '#e2e8f0',
} as const;

function Kpi({ label, value, accent }: { label: string; value: string; accent?: boolean }): React.ReactElement {
  return (
    <div className="card">
      <p className="text-xs font-semibold uppercase tracking-wider text-faint">{label}</p>
      <p className={`mt-1 text-2xl font-black ${accent ? 'text-primary' : ''}`}>{value}</p>
    </div>
  );
}
