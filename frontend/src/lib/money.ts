import type { BillDiscountSpec, CartLine, DiscountType } from '../types';
import type { CartTotals } from '../types';

/**
 * Cent-safe money math replicating POS-Core's CheckoutEngine exactly:
 *   gross    = round2(unitPrice * qty)
 *   taxable  = max(gross - discount, 0)
 *   tax      = round2(taxable * taxRate)
 *   lineTotal= round2(taxable + tax)
 *   total    = round2(subtotal - discountTotal + taxTotal)
 * Decimal.toDecimalPlaces uses ROUND_HALF_UP; we work in integer cents
 * to avoid IEEE-754 drift and round half-up on the cent boundary.
 */
export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function lineGross(line: Pick<CartLine, 'unitPriceSnapshot' | 'qty'>): number {
  return round2(line.unitPriceSnapshot * line.qty);
}

export function lineTaxable(line: Pick<CartLine, 'unitPriceSnapshot' | 'qty' | 'discountSnapshot'>): number {
  return Math.max(round2(lineGross(line) - line.discountSnapshot), 0);
}

export function lineTax(
  line: Pick<CartLine, 'unitPriceSnapshot' | 'qty' | 'discountSnapshot' | 'taxRateSnapshot'>,
): number {
  return round2(lineTaxable(line) * line.taxRateSnapshot);
}

export function lineTotal(
  line: Pick<CartLine, 'unitPriceSnapshot' | 'qty' | 'discountSnapshot' | 'taxRateSnapshot'>,
): number {
  return round2(lineTaxable(line) + lineTax(line));
}

/**
 * Resolve a discount spec into an absolute amount against a base, capped so it
 * can never exceed the base (no negative lines/totals).
 *   PERCENT → value is a whole percent (10 = 10%)
 *   FIXED   → value is an absolute currency amount
 */
export function computeDiscountAmount(base: number, type: DiscountType, value: number): number {
  if (base <= 0 || value <= 0) return 0;
  const raw = type === 'PERCENT' ? (base * value) / 100 : value;
  return Math.min(round2(raw), round2(base));
}

/**
 * Distribute a bill-wide discount across cart lines proportionally to each
 * line's gross, folding it into discountSnapshot. This keeps the existing
 * per-line checkout/sync path unchanged — a bill discount is just extra line
 * discount — while the cent remainder lands on the last line so the sum is exact.
 */
export function applyBillDiscount(
  lines: readonly CartLine[],
  bill: BillDiscountSpec | null,
): CartLine[] {
  const copy = lines.map((line) => ({ ...line }));
  if (!bill || copy.length === 0) return copy;

  const grosses = copy.map((line) => lineGross(line));
  const subtotal = round2(grosses.reduce((sum, g) => sum + g, 0));
  const target = computeDiscountAmount(subtotal, bill.type, bill.value);
  if (target <= 0) return copy;

  let allocated = 0;
  copy.forEach((line, i) => {
    const share =
      i === copy.length - 1
        ? round2(target - allocated)
        : round2((target * grosses[i]) / subtotal);
    allocated = round2(allocated + share);
    line.discountSnapshot = round2(line.discountSnapshot + share);
  });
  return copy;
}

export function computeCartTotals(lines: readonly CartLine[]): CartTotals {
  let subtotal = 0;
  let taxTotal = 0;
  let discountTotal = 0;
  for (const line of lines) {
    subtotal = round2(subtotal + lineGross(line));
    taxTotal = round2(taxTotal + lineTax(line));
    discountTotal = round2(discountTotal + line.discountSnapshot);
  }
  return {
    subtotal,
    taxTotal,
    discountTotal,
    total: round2(subtotal - discountTotal + taxTotal),
  };
}

/**
 * Active shop currency (ISO-4217). Set once at login / app start from the
 * tenant branding so every formatMoney() call renders the shop's currency
 * without threading it through hundreds of call sites.
 */
let activeCurrency = 'USD';

export function setActiveCurrency(code: string | null | undefined): void {
  if (code && code.length === 3) activeCurrency = code.toUpperCase();
}

export function getActiveCurrency(): string {
  return activeCurrency;
}

export function formatMoney(value: number | string, currency = activeCurrency): string {
  const numeric = typeof value === 'string' ? Number(value) : value;
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(
      Number.isFinite(numeric) ? numeric : 0,
    );
  } catch {
    // Unknown/invalid currency code — fall back to a plain number with the code.
    return `${currency} ${(Number.isFinite(numeric) ? numeric : 0).toFixed(2)}`;
  }
}
