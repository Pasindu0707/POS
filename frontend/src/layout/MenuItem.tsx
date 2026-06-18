import { NavLink } from 'react-router-dom';
import type { MenuItem as MenuItemModel } from './menu.model';
import { useLayoutStore, isDesktop } from '../theme/layout.store';

/** A single sidebar link. Closes the mobile drawer on navigation. */
export function MenuItem({ item }: { item: MenuItemModel }): React.ReactElement {
  const resetMenu = useLayoutStore((s) => s.resetMenu);
  const Icon = item.icon;

  return (
    <li>
      <NavLink
        to={item.to}
        title={item.label}
        onClick={() => {
          if (!isDesktop()) resetMenu();
        }}
        className={({ isActive }) => `layout-menu-item${isActive ? ' active' : ''}`}
      >
        <Icon className="menu-icon" size={20} strokeWidth={2} />
        <span className="menu-label">{item.label}</span>
      </NavLink>
    </li>
  );
}
