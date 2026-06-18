import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { StatusBar } from './StatusBar';
import { ProfileSidebar } from './ProfileSidebar';
import { ThemeConfigurator } from './ThemeConfigurator';
import { pullCatalog } from '../services/catalog.service';
import { useNetworkStore } from '../stores/network.store';
import { useLayoutStore } from '../theme/layout.store';

const MENU_THEME_CLASS = {
  colorScheme: 'layout-colorscheme-menu',
  primaryColor: 'layout-primarycolor-menu',
  transparent: 'layout-transparent-menu',
} as const;

/**
 * Apollo application shell (React port of app.layout.ts). Composes the sidebar,
 * topbar, content area, status bar and the two slide-overs, and derives the
 * container modifier classes that the layout CSS keys off of.
 */
export function AppShell(): React.ReactElement {
  const online = useNetworkStore((s) => s.online);
  const layout = useLayoutStore();
  const { pathname } = useLocation();
  const [hydrating, setHydrating] = useState(false);

  // Hydrate the IndexedDB catalog mirror on entry and whenever we come back online.
  useEffect(() => {
    if (!online) return;
    let cancelled = false;
    setHydrating(true);
    pullCatalog()
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setHydrating(false);
      });
    return () => {
      cancelled = true;
    };
  }, [online]);

  // Collapse any transient overlay menu when the route changes.
  useEffect(() => {
    layout.resetMenu();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const containerClass = [
    'layout-container',
    layout.darkTheme ? 'layout-dark' : 'layout-light',
    MENU_THEME_CLASS[layout.menuTheme],
    `layout-${layout.menuMode}`,
    layout.menuMode === 'static' && layout.staticMenuDesktopInactive ? 'layout-static-inactive' : '',
    layout.overlayMenuActive ? 'layout-overlay-active' : '',
    layout.staticMenuMobileActive ? 'layout-mobile-active' : '',
    layout.sidebarActive ? 'layout-sidebar-active' : '',
    layout.anchored ? 'layout-sidebar-anchored' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const dismissOverlays = (): void => {
    layout.resetMenu();
  };

  return (
    <div className={containerClass}>
      <Sidebar />
      <div className="layout-content-wrapper">
        <Topbar />
        <main className="layout-content">
          <Outlet />
        </main>
        <StatusBar hydrating={hydrating} />
      </div>
      <ProfileSidebar />
      <ThemeConfigurator />
      <div className="layout-mask" onClick={dismissOverlays} />
    </div>
  );
}
