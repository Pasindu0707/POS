import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { AuthBranch, AuthConfig, AuthUser, FeatureKey, PlanSummary, Role, TenantBranding } from '../types';
import { NAV_FEATURE_REQUIREMENTS } from '../lib/features';

export interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: AuthUser | null;
  /** Shop branding (name/currency/logo) — cached so receipts work offline. */
  tenant: TenantBranding | null;
  /** The branch this terminal is signed in to. */
  branch: AuthBranch | null;
  /** Platform config delivered at login (e.g. loyalty redeem rate). */
  config: AuthConfig | null;
  /** Subscription plan: feature flags + quotas, delivered at login. */
  plan: PlanSummary | null;
  /** Tenant UUID used for login before a JWT exists (persisted per terminal). */
  pendingTenantId: string | null;
  setSession: (session: {
    accessToken: string;
    refreshToken: string;
    user: AuthUser;
    tenant: TenantBranding;
    branch: AuthBranch | null;
    config: AuthConfig;
    plan: PlanSummary;
  }) => void;
  setTokens: (accessToken: string, refreshToken: string) => void;
  setBranch: (branch: AuthBranch | null) => void;
  setPendingTenantId: (tenantId: string) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      tenant: null,
      branch: null,
      config: null,
      plan: null,
      pendingTenantId: null,

      setSession: ({ accessToken, refreshToken, user, tenant, branch, config, plan }) =>
        set({ accessToken, refreshToken, user, tenant, branch, config, plan, pendingTenantId: user.tenantId }),

      setTokens: (accessToken, refreshToken) => set({ accessToken, refreshToken }),

      setBranch: (branch) => set({ branch }),

      setPendingTenantId: (tenantId) => set({ pendingTenantId: tenantId }),

      clearSession: () =>
        set({ accessToken: null, refreshToken: null, user: null, tenant: null, branch: null, config: null, plan: null }),
    }),
    {
      name: 'pos-auth',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);

/** Route-permission map. A role may open a route only when listed. */
export const ROUTE_PERMISSIONS: Record<string, Role[]> = {
  register: ['OWNER', 'MANAGER', 'CASHIER'],
  transactions: ['OWNER', 'MANAGER', 'CASHIER'],
  customers: ['OWNER', 'MANAGER', 'CASHIER'],
  shifts: ['OWNER', 'MANAGER', 'CASHIER'],
  'sync-audit': ['OWNER', 'MANAGER'],
  inventory: ['OWNER', 'MANAGER'],
  discounts: ['OWNER', 'MANAGER'],
  branches: ['OWNER', 'MANAGER'],
  stock: ['OWNER', 'MANAGER'],
  'gift-cards': ['OWNER', 'MANAGER'],
  employees: ['OWNER', 'MANAGER'],
  reports: ['OWNER', 'MANAGER'],
};

export function canAccess(role: Role | undefined, routeKey: keyof typeof ROUTE_PERMISSIONS): boolean {
  if (!role) return false;
  return ROUTE_PERMISSIONS[routeKey]?.includes(role) ?? false;
}

/** True when the current plan enables `feature`. Reads the persisted store. */
export function hasFeature(feature: FeatureKey): boolean {
  return useAuthStore.getState().plan?.features.includes(feature) ?? false;
}

/** React hook: re-renders when the plan changes. */
export function useFeature(feature: FeatureKey): boolean {
  return useAuthStore((s) => s.plan?.features.includes(feature) ?? false);
}

/**
 * Combined gate for a nav route: the role must allow it AND, if the route
 * requires a premium feature, the plan must include it.
 */
export function canUseRoute(
  role: Role | undefined,
  plan: PlanSummary | null,
  routeKey: keyof typeof ROUTE_PERMISSIONS,
): boolean {
  if (!canAccess(role, routeKey)) return false;
  const requiredFeature = NAV_FEATURE_REQUIREMENTS[routeKey];
  if (requiredFeature && !(plan?.features.includes(requiredFeature) ?? false)) return false;
  return true;
}
