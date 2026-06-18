import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, LogOut, Building2 } from 'lucide-react';
import { db } from '../db/pos-database';
import { pullCatalog } from '../services/catalog.service';
import { logout } from '../services/auth.service';
import { switchMyBranch } from '../services/employees.service';
import { listLocations } from '../services/locations.service';
import { useAuthStore } from '../stores/auth.store';
import { useNetworkStore } from '../stores/network.store';
import { useLayoutStore } from '../theme/layout.store';
import type { Location } from '../types';

/** Right slide-over: user identity, operating-branch switch, sign-out. */
export function ProfileSidebar(): React.ReactElement {
  const visible = useLayoutStore((s) => s.profileSidebarVisible);
  const close = (): void => useLayoutStore.getState().setProfileSidebar(false);
  const user = useAuthStore((s) => s.user);
  const branch = useAuthStore((s) => s.branch);
  const online = useNetworkStore((s) => s.online);
  const navigate = useNavigate();
  const [locations, setLocations] = useState<Location[]>([]);
  const [busy, setBusy] = useState(false);

  const canSwitchBranch = (user?.role === 'OWNER' || user?.role === 'MANAGER') && locations.length > 1;

  useEffect(() => {
    if (!visible || !online || (user?.role !== 'OWNER' && user?.role !== 'MANAGER')) return;
    listLocations()
      .then(setLocations)
      .catch(() => undefined);
  }, [visible, online, user?.role]);

  const handleSwitchBranch = async (locationId: string): Promise<void> => {
    if (locationId === branch?.id) return;
    setBusy(true);
    try {
      const next = await switchMyBranch(locationId);
      useAuthStore.getState().setBranch(next);
      await pullCatalog().catch(() => undefined); // re-mirror the new branch's stock
    } catch {
      // ignore — the badge stays on the previous branch
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async (): Promise<void> => {
    const pending = await db.sync_queue.where('status').equals('PENDING').count();
    if (pending > 0) {
      const proceed = window.confirm(
        `${pending} offline sale(s) have not synced yet. Logging out wipes local data. Continue?`,
      );
      if (!proceed) return;
    }
    await logout();
    navigate('/login');
  };

  return (
    <>
      <div
        className={`fixed inset-0 z-[1000] bg-black/40 transition-opacity ${
          visible ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={close}
      />
      <aside
        className={`fixed inset-y-0 right-0 z-[1001] flex w-80 max-w-[90vw] flex-col transition-transform duration-300 ${
          visible ? 'translate-x-0' : 'translate-x-full'
        }`}
        style={{ backgroundColor: 'var(--surface-card)', borderLeft: '1px solid var(--surface-border)' }}
      >
        <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid var(--surface-border)' }}>
          <h2 className="text-base font-bold">Profile</h2>
          <button type="button" className="topbar-menubutton" onClick={close} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <div className="flex items-center gap-3">
            <span
              className="grid size-12 place-items-center rounded-full text-lg font-bold"
              style={{ backgroundColor: 'var(--primary-color)', color: 'var(--primary-contrast)' }}
            >
              {user?.fullName?.[0]?.toUpperCase() ?? 'U'}
            </span>
            <div className="min-w-0">
              <p className="truncate font-semibold">{user?.fullName}</p>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                {user?.role}
              </p>
            </div>
          </div>

          {canSwitchBranch && (
            <div className="mt-6">
              <label className="label flex items-center gap-1.5">
                <Building2 size={13} /> Operating branch
              </label>
              <select
                className="input !py-2 text-sm"
                value={branch?.id ?? ''}
                disabled={busy}
                onChange={(e) => void handleSwitchBranch(e.target.value)}
              >
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.type === 'WAREHOUSE' ? '🏬' : '🏢'} {l.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="p-5" style={{ borderTop: '1px solid var(--surface-border)' }}>
          <button type="button" onClick={() => void handleLogout()} className="btn-ghost w-full">
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </aside>
    </>
  );
}
