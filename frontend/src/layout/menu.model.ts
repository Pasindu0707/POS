import {
  ShoppingCart,
  ReceiptText,
  Users,
  Package,
  Boxes,
  Tag,
  Gift,
  Building2,
  IdCard,
  TrendingUp,
  Satellite,
  type LucideIcon,
} from 'lucide-react';
import type { ROUTE_PERMISSIONS } from '../stores/auth.store';

export type RouteKey = keyof typeof ROUTE_PERMISSIONS;

export interface MenuItem {
  label: string;
  to: string;
  icon: LucideIcon;
  /** Gating key — must match the route's key in ROUTE_PERMISSIONS / NAV_FEATURE_REQUIREMENTS. */
  key: RouteKey;
}

export interface MenuGroup {
  label: string;
  items: MenuItem[];
}

/**
 * Grouped navigation model (replaces the flat `NAV_ITEMS` in the old layout).
 * Each item keeps its original route key so the existing role + plan-feature
 * gating (`canUseRoute`) continues to govern visibility unchanged.
 */
export const MENU_MODEL: MenuGroup[] = [
  {
    label: 'Sell',
    items: [
      { label: 'Register', to: '/register', icon: ShoppingCart, key: 'register' },
      { label: 'Sales', to: '/transactions', icon: ReceiptText, key: 'transactions' },
    ],
  },
  {
    label: 'Catalog',
    items: [
      { label: 'Inventory', to: '/inventory', icon: Package, key: 'inventory' },
      { label: 'Stock', to: '/stock', icon: Boxes, key: 'stock' },
      { label: 'Discounts', to: '/discounts', icon: Tag, key: 'discounts' },
      { label: 'Gift cards', to: '/gift-cards', icon: Gift, key: 'gift-cards' },
    ],
  },
  {
    label: 'People',
    items: [
      { label: 'Customers', to: '/customers', icon: Users, key: 'customers' },
      { label: 'Staff', to: '/employees', icon: IdCard, key: 'employees' },
    ],
  },
  {
    label: 'Organization',
    items: [{ label: 'Branches', to: '/branches', icon: Building2, key: 'branches' }],
  },
  {
    label: 'Insights',
    items: [{ label: 'Reports', to: '/reports', icon: TrendingUp, key: 'reports' }],
  },
  {
    label: 'System',
    items: [{ label: 'Sync Audit', to: '/sync-audit', icon: Satellite, key: 'sync-audit' }],
  },
];

/** Flat lookup of route path → human label, for breadcrumbs and the topbar title. */
export const ROUTE_LABELS: Record<string, string> = MENU_MODEL.flatMap((g) => g.items).reduce(
  (acc, item) => {
    acc[item.to] = item.label;
    return acc;
  },
  {} as Record<string, string>,
);
