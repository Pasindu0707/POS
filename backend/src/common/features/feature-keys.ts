/**
 * Plan-feature catalog (Phase 0 — plan tiers foundation).
 *
 * A subscription plan stores an array of these keys in `SubscriptionPlan.features`.
 * Routes gate on them with `@RequiresFeature('multi-branch')` (see FeatureGuard);
 * the client mirrors the same keys to hide/disable UI (see frontend lib/features).
 *
 * Keys here are the single source of truth — add a key before referencing it.
 * "Always-on" capabilities (core POS, basic tax, cash drawer, numbered receipts)
 * are NOT listed: every tier has them, so they are never gated.
 */
export const FEATURE_KEYS = [
  // ---- Growth tier ----
  'multi-branch', // locations, warehouses, per-branch stock, transfers
  'gift-cards',
  'loyalty',
  'tax-engine', // multi-jurisdiction tax, exemptions, holidays
  'promotions', // BOGO / coupons / happy-hour
  'purchasing', // suppliers + purchase orders + stocktake
  'variants', // product variants / modifiers / bundles
  'customer-display', // customer-facing second screen
  'digital-receipts', // email / SMS receipts
  // ---- Enterprise tier ----
  'custom-roles', // custom roles & granular permissions
  'api-webhooks', // public API + webhooks
  'multi-currency', // currency selection at sale time
  'accounting-export', // QuickBooks / Xero / CSV export
] as const;

export type FeatureKey = (typeof FEATURE_KEYS)[number];

const FEATURE_KEY_SET = new Set<string>(FEATURE_KEYS);

/** True when `key` is a recognized feature key. */
export function isFeatureKey(key: unknown): key is FeatureKey {
  return typeof key === 'string' && FEATURE_KEY_SET.has(key);
}

/**
 * Coerce an unknown `features` column value (Prisma `Json`) into a clean,
 * de-duplicated list of valid keys. Tolerates legacy/garbage rows.
 */
export function normalizeFeatures(value: unknown): FeatureKey[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(isFeatureKey))];
}

/**
 * A value treated as "unlimited" for the integer quota columns
 * (maxUsers / maxProducts / maxLocations). Large enough never to be hit;
 * keeps the columns plain non-null integers (no nullable special-casing).
 */
export const UNLIMITED = 1_000_000;
