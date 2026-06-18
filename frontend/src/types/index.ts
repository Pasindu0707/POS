// ============================================================
// POS-Client domain types — mirrors POS-Core (NestJS + Prisma).
// Server money fields are Prisma Decimals serialized as strings;
// local (Dexie) money fields are plain numbers rounded to cents.
// ============================================================

export type Role = 'OWNER' | 'MANAGER' | 'CASHIER';
export type TenantStatus = 'ACTIVE' | 'SUSPENDED';
export type TransactionStatus = 'COMPLETED' | 'VOIDED' | 'REFUNDED' | 'PARTIALLY_REFUNDED';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
export type PaymentMethod =
  | 'CASH'
  | 'CARD_TERMINAL'
  | 'VISA'
  | 'MASTERCARD'
  | 'BANK_TRANSFER'
  | 'GIFT_CARD'
  | 'LOYALTY';
export type TransactionSource = 'POS' | 'OFFLINE_SYNC';
export type InventoryReason = 'SALE' | 'REFUND' | 'RESTOCK' | 'ADJUSTMENT';
export type DiscountType = 'PERCENT' | 'FIXED';
export type DiscountScope = 'PRODUCT' | 'BILL';
export type LocationType = 'BRANCH' | 'WAREHOUSE';

// ---------- Auth ----------

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  tenantId: string;
}

export interface TenantBranding {
  id: string;
  shopName: string;
  currencyCode: string;
  logo: string | null;
}

export interface AuthBranch {
  id: string;
  name: string;
  type: LocationType;
}

export interface AuthConfig {
  loyaltyRedeemPointsPerCurrency: number;
}

/** Premium feature keys (mirrors backend src/common/features/feature-keys.ts). */
export type FeatureKey =
  | 'multi-branch'
  | 'gift-cards'
  | 'loyalty'
  | 'tax-engine'
  | 'promotions'
  | 'purchasing'
  | 'variants'
  | 'customer-display'
  | 'digital-receipts'
  | 'custom-roles'
  | 'api-webhooks'
  | 'multi-currency'
  | 'accounting-export';

/** The active tenant's plan: feature flags + quotas, delivered at login. */
export interface PlanSummary {
  planName: string;
  features: FeatureKey[];
  maxUsers: number;
  maxProducts: number;
  maxLocations: number;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
  tenant: TenantBranding;
  branch: AuthBranch | null;
  config: AuthConfig;
  plan: PlanSummary;
}

// ---------- Control plane (admin schema) ----------

export interface SubscriptionPlan {
  id: string;
  planName: string;
  maxUsers: number;
  maxProducts: number;
  maxLocations: number;
  features: FeatureKey[];
  monthlyPrice: string;
  createdAt: string;
}

export interface Tenant {
  id: string;
  shopName: string;
  subdomain: string;
  planId: string;
  status: TenantStatus;
  currencyCode: string;
  logo: string | null;
  createdAt: string;
  plan?: SubscriptionPlan;
}

export interface OnboardTenantPayload {
  shopName: string;
  subdomain: string;
  planId: string;
  ownerFullName: string;
  ownerEmail: string;
  ownerPassword: string;
  currencyCode?: string;
  logo?: string | null;
}

export interface OnboardingResult {
  tenant: Tenant;
  owner: { id: string; email: string; role: Role };
}

// ---------- Catalog ----------

export interface ApiCategory {
  id: string;
  tenantId: string;
  name: string;
  createdAt: string;
}

// ---------- Discounts ----------

export interface Discount {
  id: string;
  tenantId: string;
  name: string;
  type: DiscountType;
  value: string;
  scope: DiscountScope;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateDiscountPayload {
  name: string;
  type: DiscountType;
  value: number;
  scope: DiscountScope;
  isActive?: boolean;
}

export type UpdateDiscountPayload = Partial<CreateDiscountPayload>;

/** A bill-wide discount selected on the register (spec, not a stored row). */
export interface BillDiscountSpec {
  type: DiscountType;
  value: number;
  name: string;
}

export interface ApiProduct {
  id: string;
  tenantId: string;
  categoryId: string | null;
  discountId: string | null;
  sku: string;
  name: string;
  price: string;
  taxRate: string;
  costPrice: string;
  stockQty: number;
  lowStockThreshold: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  discount?: Discount | null;
}

export interface CreateProductPayload {
  sku: string;
  name: string;
  price: number;
  taxRate?: number;
  costPrice?: number;
  stockQty?: number;
  lowStockThreshold?: number;
  categoryId?: string;
  discountId?: string | null;
}

export type UpdateProductPayload = Partial<CreateProductPayload> & { isActive?: boolean };

export interface InventoryLogEntry {
  id: string;
  tenantId: string;
  productId: string;
  changeQty: number;
  reason: InventoryReason;
  employeeId: string | null;
  note: string | null;
  createdAt: string;
  product?: { sku: string; name: string };
}

// ---------- Customers / loyalty ----------

export interface ApiCustomer {
  id: string;
  tenantId: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LoyaltyBalance {
  customerId: string;
  lifetimeSpend: string;
  pointsEarned: number;
  pointsRedeemed: number;
  pointsBalance: number;
}

export interface LoyaltyRedemption {
  id: string;
  customerId: string;
  points: number;
  note: string | null;
  createdAt: string;
}

// ---------- Sales ----------

export interface ApiLineItem {
  id: string;
  transactionId: string;
  productId: string;
  qty: number;
  unitPriceSnapshot: string;
  taxRateSnapshot: string;
  discountSnapshot: string;
  lineTotal: string;
  createdAt: string;
  product?: { sku: string; name: string };
}

export interface ApiPayment {
  id: string;
  transactionId: string;
  method: PaymentMethod;
  amount: string;
  status: PaymentStatus;
  idempotencyKey: string;
  stripePaymentIntentId: string | null;
  cashReceived: string | null;
  changeGiven: string | null;
  createdAt: string;
}

export interface ApiTransaction {
  id: string;
  employeeId: string;
  customerId: string | null;
  subtotal: string;
  taxTotal: string;
  discountTotal: string;
  total: string;
  status: TransactionStatus;
  paymentStatus: PaymentStatus;
  source: TransactionSource;
  clientCreatedAt: string | null;
  createdAt: string;
  lineItems: ApiLineItem[];
  payments: ApiPayment[];
  refunds?: unknown[];
  customer?: ApiCustomer | null;
}

export interface CheckoutItemPayload {
  productId: string;
  qty: number;
  discount?: number;
}

export interface CheckoutPaymentInput {
  method: PaymentMethod;
  amount?: number;
  cashReceived?: number;
  giftCardCode?: string;
}

export interface CheckoutPayload {
  id?: string;
  items: CheckoutItemPayload[];
  customerId?: string;
  idempotencyKey: string;
  payments: CheckoutPaymentInput[];
}

/** A single tender a cashier adds in the split-payment modal. */
export interface Tender {
  method: PaymentMethod;
  amount: number;
  cashReceived?: number;
  giftCardCode?: string;
}

export interface ReceiptPayment {
  method: PaymentMethod;
  amount: number;
  cashReceived?: number;
  changeGiven?: number;
}

export interface GiftCard {
  id: string;
  code: string;
  initialBalance: string;
  balance: string;
  isActive: boolean;
  customerId: string | null;
  createdAt: string;
}

export interface EngineResult {
  transaction: ApiTransaction;
  replayed: boolean;
  stockConflicts: { productId: string; resultingStock: number }[];
}

// ---------- Payments (Stripe Terminal) ----------

export interface TerminalConnectionToken {
  secret: string;
}

export interface TerminalIntent {
  paymentIntentId: string;
  clientSecret: string | null;
  amount: string;
}

// ---------- Employees / shifts ----------

export interface Employee {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  createdAt?: string;
  locationId?: string | null;
  location?: { id: string; name: string; type: LocationType } | null;
}

// ---------- Locations / branches / stock ----------

export interface Location {
  id: string;
  name: string;
  type: LocationType;
  address: string | null;
  isActive: boolean;
  createdAt?: string;
}

export interface CreateLocationPayload {
  name: string;
  type: LocationType;
  address?: string;
}

export type UpdateLocationPayload = Partial<CreateLocationPayload> & { isActive?: boolean };

export interface LocationStockRow {
  productId: string;
  sku: string;
  name: string;
  price: string;
  lowStockThreshold: number;
  qty: number;
}

export interface StockTransferItem {
  id: string;
  productId: string;
  qty: number;
  product?: { sku: string; name: string };
}

export interface StockTransfer {
  id: string;
  fromLocationId: string;
  toLocationId: string;
  note: string | null;
  createdAt: string;
  items: StockTransferItem[];
  fromLocation?: { name: string };
  toLocation?: { name: string };
}

export interface CreateTransferPayload {
  fromLocationId: string;
  toLocationId: string;
  note?: string;
  items: { productId: string; qty: number }[];
}

export interface Shift {
  id: string;
  employeeId: string;
  clockIn: string;
  clockOut: string | null;
  createdAt: string;
  employee?: { id: string; fullName: string; email: string; role: Role };
}

export type ClockOutResult = Shift & { durationMinutes: number };

// ---------- Reporting ----------

export interface DailySalesReport {
  date: string;
  transactionCount: number;
  grossSales: string;
  taxCollected: string;
  discountsGiven: string;
  avgTicket: string;
}

export interface ShiftSummaryRow {
  shiftId: string;
  employeeId: string;
  employeeName: string;
  clockIn: string;
  clockOut: string | null;
  transactionCount: number;
  revenue: string;
}

export interface TaxLiabilityRow {
  day: string;
  taxCollected: string;
}

export interface TopSkuRow {
  sku: string;
  name: string;
  unitsSold: number;
  revenue: string;
}

export interface BranchSalesRow {
  branchId: string | null;
  branchName: string;
  transactionCount: number;
  revenue: string;
  avgTicket: string;
}

export interface PaymentMethodRow {
  method: PaymentMethod;
  paymentCount: number;
  total: string;
}

export interface StockByLocationRow {
  locationId: string;
  locationName: string;
  locationType: LocationType;
  units: number;
  lowStockItems: number;
  stockValue: string;
}

// ---------- Sync (/sync/flush wire contract) ----------

export interface OfflineLineItemPayload {
  productId: string;
  qty: number;
  unitPriceSnapshot: number;
  taxRateSnapshot: number;
  discount?: number;
}

export interface OfflineTransactionPayload {
  id: string;
  clientCreatedAt: string;
  customerId?: string;
  idempotencyKey: string;
  items: OfflineLineItemPayload[];
  payment: { method: PaymentMethod; cashReceived?: number };
}

export interface SyncFlushPayload {
  transactions: OfflineTransactionPayload[];
}

export interface SyncItemResult {
  id: string;
  reason?: string;
  stockConflict?: boolean;
}

export interface SyncReport {
  processed: SyncItemResult[];
  skipped: SyncItemResult[];
  rejected: SyncItemResult[];
}

// ============================================================
// Local Dexie rows (snake_case mirrors of the server schema —
// the register reads/writes ONLY these while operating).
// ============================================================

export interface LocalProduct {
  id: string;
  sku: string;
  name: string;
  price: number;
  tax_rate: number;
  cost_price: number;
  stock_qty: number;
  low_stock_threshold: number;
  is_active: 0 | 1;
  category_id: string | null;
  tenant_id: string;
  // Cached active product-scope discount (null when unassigned/inactive).
  discount_type: DiscountType | null;
  discount_value: number | null;
  discount_name: string | null;
}

export interface LocalDiscount {
  id: string;
  name: string;
  type: DiscountType;
  value: number;
  scope: DiscountScope;
  is_active: 0 | 1;
  tenant_id: string;
}

export interface LocalCategory {
  id: string;
  name: string;
  tenant_id: string;
}

export interface LocalCustomer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  loyalty_points: number;
  tenant_id: string;
}

export interface LocalTransaction {
  id: string;
  employee_id: string;
  customer_id: string | null;
  subtotal: number;
  tax_total: number;
  discount_total: number;
  total: number;
  status: TransactionStatus;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod;
  cash_received: number | null;
  change_given: number | null;
  idempotency_key: string;
  created_at: string;
  synced: 0 | 1;
  tenant_id: string;
}

export interface LocalLineItem {
  id: string;
  transaction_id: string;
  product_id: string;
  product_name: string;
  product_sku: string;
  qty: number;
  unit_price_snapshot: number;
  tax_rate_snapshot: number;
  discount_snapshot: number;
  line_total: number;
}

export type SyncQueueStatus = 'PENDING' | 'IN_FLIGHT' | 'REJECTED';

export interface SyncQueueRow {
  id: string;
  payload_type: 'TRANSACTION';
  payload: string; // JSON-serialized OfflineTransactionPayload
  status: SyncQueueStatus;
  retry_count: number;
  created_at: string;
}

export type SyncAlertSeverity = 'INFO' | 'WARNING' | 'CRITICAL';

export interface SyncAlertRow {
  id: string;
  transaction_id: string;
  severity: SyncAlertSeverity;
  message: string;
  created_at: string;
  acknowledged: 0 | 1;
}

// ---------- Runtime cart ----------

export interface CartLine {
  lineId: string;
  productId: string;
  sku: string;
  name: string;
  qty: number;
  unitPriceSnapshot: number;
  taxRateSnapshot: number;
  discountSnapshot: number;
  /**
   * Active product-scope discount carried from the catalog. When present the
   * cart recomputes discountSnapshot from it on every qty change; a manual
   * line discount clears it (manual override).
   */
  discountType: DiscountType | null;
  discountValue: number | null;
  discountName: string | null;
}

export interface CartTotals {
  subtotal: number;
  taxTotal: number;
  discountTotal: number;
  total: number;
}
