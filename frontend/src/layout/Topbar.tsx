import { Menu, Search, Palette, Sun, Moon, Wifi, WifiOff } from 'lucide-react';
import { Breadcrumb } from './Breadcrumb';
import { useLayoutStore } from '../theme/layout.store';
import { useAuthStore } from '../stores/auth.store';
import { useNetworkStore } from '../stores/network.store';
import { useSyncStore } from '../stores/sync.store';

/** Top application bar: menu toggle, breadcrumb, search, status, theme + profile. */
export function Topbar(): React.ReactElement {
  const onMenuToggle = useLayoutStore((s) => s.onMenuToggle);
  const toggleDark = useLayoutStore((s) => s.toggleDarkTheme);
  const dark = useLayoutStore((s) => s.darkTheme);
  const setConfig = useLayoutStore((s) => s.setConfigSidebar);
  const setProfile = useLayoutStore((s) => s.setProfileSidebar);
  const user = useAuthStore((s) => s.user);
  const online = useNetworkStore((s) => s.online);
  const pendingCount = useSyncStore((s) => s.pendingCount);

  const initials = (user?.fullName ?? 'U')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <header className="layout-topbar">
      <div className="topbar-start">
        <button type="button" className="topbar-menubutton" onClick={onMenuToggle} aria-label="Toggle menu">
          <Menu size={20} />
        </button>
        <Breadcrumb />
      </div>

      <div className="topbar-end">
        <div className="relative hidden sm:block">
          <Search
            size={16}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--text-faint)' }}
          />
          <input type="text" placeholder="Search" className="input !py-2 !pl-9 w-44" />
        </div>

        <span
          className={`badge ${online ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}
          title={online ? 'Online' : 'Offline — sales queue locally'}
        >
          {online ? <Wifi size={14} /> : <WifiOff size={14} />}
          {pendingCount > 0 ? `${pendingCount} queued` : online ? 'Online' : 'Offline'}
        </span>

        <button type="button" className="topbar-menubutton" onClick={toggleDark} aria-label="Toggle dark mode">
          {dark ? <Sun size={20} /> : <Moon size={20} />}
        </button>
        <button type="button" className="topbar-menubutton" onClick={() => setConfig(true)} aria-label="Theme settings">
          <Palette size={20} />
        </button>

        <button
          type="button"
          onClick={() => setProfile(true)}
          className="grid size-9 place-items-center rounded-full text-sm font-semibold"
          style={{ backgroundColor: 'var(--primary-color)', color: 'var(--primary-contrast)' }}
          aria-label="Profile"
        >
          {initials}
        </button>
      </div>
    </header>
  );
}
