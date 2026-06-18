import type { FeatureKey } from '../types';

/**
 * Plan-feature catalog (client mirror of backend feature-keys.ts).
 * Drives upsell copy and the admin plan editor. Server routes are the real
 * gate (FeatureGuard); this only hides/disables UI a tenant can't use.
 */
export interface FeatureMeta {
  key: FeatureKey;
  label: string;
  /** Lowest tier that bundles this feature, for upsell messaging. */
  tier: 'Growth' | 'Enterprise';
}

export const FEATURE_CATALOG: FeatureMeta[] = [
  { key: 'multi-branch', label: 'Multi-branch & transfers', tier: 'Growth' },
  { key: 'gift-cards', label: 'Gift cards', tier: 'Growth' },
  { key: 'loyalty', label: 'Loyalty program', tier: 'Growth' },
  { key: 'tax-engine', label: 'Tax engine (jurisdictions, exemptions)', tier: 'Growth' },
  { key: 'promotions', label: 'Promotions (BOGO / coupons)', tier: 'Growth' },
  { key: 'purchasing', label: 'Purchasing & stocktake', tier: 'Growth' },
  { key: 'variants', label: 'Variants & modifiers', tier: 'Growth' },
  { key: 'customer-display', label: 'Customer-facing display', tier: 'Growth' },
  { key: 'digital-receipts', label: 'Digital receipts (email / SMS)', tier: 'Growth' },
  { key: 'custom-roles', label: 'Custom roles & permissions', tier: 'Enterprise' },
  { key: 'api-webhooks', label: 'API & webhooks', tier: 'Enterprise' },
  { key: 'multi-currency', label: 'Multi-currency', tier: 'Enterprise' },
  { key: 'accounting-export', label: 'Accounting export', tier: 'Enterprise' },
];

export const FEATURE_LABELS: Record<FeatureKey, string> = FEATURE_CATALOG.reduce(
  (acc, f) => {
    acc[f.key] = f.label;
    return acc;
  },
  {} as Record<FeatureKey, string>,
);

/**
 * Nav route key → required feature. Routes not listed are always available
 * (core POS). "branches"/"stock" need multi-branch; "gift-cards" needs the
 * gift-card feature.
 */
export const NAV_FEATURE_REQUIREMENTS: Partial<Record<string, FeatureKey>> = {
  branches: 'multi-branch',
  stock: 'multi-branch',
  'gift-cards': 'gift-cards',
};
