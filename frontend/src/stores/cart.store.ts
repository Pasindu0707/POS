import { create } from 'zustand';
import { computeCartTotals, computeDiscountAmount, round2 } from '../lib/money';
import { uuidv4 } from '../lib/uuid';
import type {
  BillDiscountSpec,
  CartLine,
  CartTotals,
  LocalCustomer,
  LocalProduct,
} from '../types';

export interface CartState {
  lines: CartLine[];
  customer: LocalCustomer | null;
  /** Bill-wide discount chosen on the register, distributed at checkout. */
  billDiscount: BillDiscountSpec | null;
  /**
   * Invariant snapshotting: prices/tax rates are frozen into the line at the
   * moment the product is added — later catalog edits never mutate the cart.
   */
  addProduct: (product: LocalProduct, qty?: number) => void;
  increment: (lineId: string) => void;
  decrement: (lineId: string) => void;
  setQty: (lineId: string, qty: number) => void;
  setLineDiscount: (lineId: string, discount: number) => void;
  removeLine: (lineId: string) => void;
  setCustomer: (customer: LocalCustomer | null) => void;
  setBillDiscount: (bill: BillDiscountSpec | null) => void;
  clear: () => void;
  totals: () => CartTotals;
}

/** A line carries a manual discount when it has no auto spec but a positive amount. */
function isManualDiscount(line: CartLine): boolean {
  return line.discountType === null && line.discountSnapshot > 0;
}

/** Re-apply a line's auto product-discount after a qty change (manual lines untouched). */
function withQty(line: CartLine, qty: number): CartLine {
  if (line.discountType && line.discountValue !== null) {
    const gross = round2(line.unitPriceSnapshot * qty);
    return { ...line, qty, discountSnapshot: computeDiscountAmount(gross, line.discountType, line.discountValue) };
  }
  return { ...line, qty };
}

export const useCartStore = create<CartState>((set, get) => ({
  lines: [],
  customer: null,
  billDiscount: null,

  addProduct: (product, qty = 1) =>
    set((state) => {
      const unitPrice = round2(product.price);
      // Merge into an existing line for the same product/price that is NOT a
      // manual-discount line (manual lines stay separate so their override holds).
      const existing = state.lines.find(
        (line) =>
          line.productId === product.id &&
          line.unitPriceSnapshot === unitPrice &&
          !isManualDiscount(line),
      );
      if (existing) {
        return {
          lines: state.lines.map((line) =>
            line.lineId === existing.lineId ? withQty(line, line.qty + qty) : line,
          ),
        };
      }
      const hasDiscount = product.discount_type !== null && product.discount_value !== null;
      const gross = round2(unitPrice * qty);
      const line: CartLine = {
        lineId: uuidv4(),
        productId: product.id,
        sku: product.sku,
        name: product.name,
        qty,
        unitPriceSnapshot: unitPrice,
        taxRateSnapshot: product.tax_rate,
        discountSnapshot: hasDiscount
          ? computeDiscountAmount(gross, product.discount_type!, product.discount_value!)
          : 0,
        discountType: product.discount_type,
        discountValue: product.discount_value,
        discountName: product.discount_name,
      };
      return { lines: [...state.lines, line] };
    }),

  increment: (lineId) =>
    set((state) => ({
      lines: state.lines.map((line) => (line.lineId === lineId ? withQty(line, line.qty + 1) : line)),
    })),

  decrement: (lineId) =>
    set((state) => ({
      lines: state.lines
        .map((line) => (line.lineId === lineId ? withQty(line, line.qty - 1) : line))
        .filter((line) => line.qty > 0),
    })),

  setQty: (lineId, qty) =>
    set((state) => ({
      lines:
        qty <= 0
          ? state.lines.filter((line) => line.lineId !== lineId)
          : state.lines.map((line) => (line.lineId === lineId ? withQty(line, Math.floor(qty)) : line)),
    })),

  // Manual override: a fixed absolute amount that clears the auto product discount.
  setLineDiscount: (lineId, discount) =>
    set((state) => ({
      lines: state.lines.map((line) =>
        line.lineId === lineId
          ? {
              ...line,
              discountSnapshot: Math.max(round2(discount), 0),
              discountType: null,
              discountValue: null,
              discountName: null,
            }
          : line,
      ),
    })),

  removeLine: (lineId) =>
    set((state) => ({ lines: state.lines.filter((line) => line.lineId !== lineId) })),

  setCustomer: (customer) => set({ customer }),

  setBillDiscount: (billDiscount) => set({ billDiscount }),

  clear: () => set({ lines: [], customer: null, billDiscount: null }),

  totals: () => computeCartTotals(get().lines),
}));
