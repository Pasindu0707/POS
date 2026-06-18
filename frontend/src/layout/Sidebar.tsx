import { MENU_MODEL } from './menu.model';
import { MenuItem } from './MenuItem';
import { canUseRoute, useAuthStore } from '../stores/auth.store';

/**
 * Application sidebar: brand header + grouped, role/plan-gated navigation.
 * (User, branch switcher and sign-out now live in the profile sidebar.)
 */
export function Sidebar(): React.ReactElement {
  const user = useAuthStore((s) => s.user);
  const tenant = useAuthStore((s) => s.tenant);
  const branch = useAuthStore((s) => s.branch);
  const plan = useAuthStore((s) => s.plan);

  return (
    <aside className="layout-sidebar">
      <div className="layout-sidebar-header">
        {tenant?.logo ? (
          <img src={tenant.logo} alt={tenant.shopName} className="size-9 rounded-xl object-contain" />
        ) : (
          <span
            className="grid size-9 place-items-center rounded-xl text-lg font-black"
            style={{ backgroundColor: 'var(--primary-color)', color: 'var(--primary-contrast)' }}
          >
            {tenant?.shopName?.[0]?.toUpperCase() ?? 'P'}
          </span>
        )}
        <div className="min-w-0">
          <p className="truncate text-sm font-bold leading-tight">{tenant?.shopName ?? 'POS-Client'}</p>
          <p className="truncate text-[11px]" style={{ color: 'var(--text-faint)' }}>
            {branch ? `${branch.type === 'WAREHOUSE' ? '🏬' : '🏢'} ${branch.name}` : 'offline-first terminal'}
          </p>
        </div>
      </div>

      <nav className="layout-menu-container">
        <ul className="layout-menu">
          {MENU_MODEL.map((group) => {
            const visible = group.items.filter((item) => canUseRoute(user?.role, plan, item.key));
            if (visible.length === 0) return null;
            return (
              <li key={group.label}>
                <div className="menu-group-label">{group.label}</div>
                <ul className="layout-menu">
                  {visible.map((item) => (
                    <MenuItem key={item.to} item={item} />
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
