import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiErrorMessage } from '../services/api';
import {
  createLocation,
  deleteLocation,
  listLocations,
  updateLocation,
} from '../services/locations.service';
import type { Location, LocationType } from '../types';

interface LocationDraft {
  name: string;
  type: LocationType;
  address: string;
}

const EMPTY_DRAFT: LocationDraft = { name: '', type: 'BRANCH', address: '' };

export function Branches(): React.ReactElement {
  const [locations, setLocations] = useState<Location[]>([]);
  const [draft, setDraft] = useState<LocationDraft>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      setLocations(await listLocations());
      setError(null);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const set = (patch: Partial<LocationDraft>): void => setDraft((d) => ({ ...d, ...patch }));
  const resetForm = (): void => {
    setDraft(EMPTY_DRAFT);
    setEditingId(null);
  };

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const payload = { name: draft.name.trim(), type: draft.type, address: draft.address.trim() || undefined };
    try {
      if (editingId) await updateLocation(editingId, payload);
      else await createLocation(payload);
      resetForm();
      await refresh();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (location: Location): Promise<void> => {
    if (!window.confirm(`Delete "${location.name}"? Only empty locations can be deleted.`)) return;
    setError(null);
    try {
      await deleteLocation(location.id);
      if (editingId === location.id) resetForm();
      await refresh();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6 p-8">
      <header>
        <h1 className="text-2xl font-bold">Branches & warehouses</h1>
        <p className="text-sm text-faint">
          Branches sell to customers. Warehouses only hold stock and feed branches via transfers.
        </p>
      </header>

      {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[2fr_1fr]">
        <section className="card overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr>
                <th className="th">Name</th>
                <th className="th">Type</th>
                <th className="th">Address</th>
                <th className="th">Status</th>
                <th className="th">Actions</th>
              </tr>
            </thead>
            <tbody>
              {locations.map((location) => (
                <tr key={location.id} className="border-t border-line">
                  <td className="td font-semibold">{location.name}</td>
                  <td className="td">
                    <span
                      className={`badge ${
                        location.type === 'WAREHOUSE' ? 'bg-hover text-muted' : 'bg-primary/15 text-primary'
                      }`}
                    >
                      {location.type === 'WAREHOUSE' ? '🏬 Warehouse' : '🏢 Branch'}
                    </span>
                  </td>
                  <td className="td text-muted">{location.address ?? '—'}</td>
                  <td className="td">
                    <span
                      className={`badge ${
                        location.isActive ? 'bg-success-soft text-success' : 'bg-hover text-muted'
                      }`}
                    >
                      {location.isActive ? 'ACTIVE' : 'OFF'}
                    </span>
                  </td>
                  <td className="td">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className="btn-ghost !px-3 !py-1.5 text-xs"
                        onClick={() => {
                          setEditingId(location.id);
                          setDraft({ name: location.name, type: location.type, address: location.address ?? '' });
                        }}
                      >
                        Edit
                      </button>
                      <button type="button" className="btn-danger !px-3 !py-1.5 text-xs" onClick={() => void remove(location)}>
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {locations.length === 0 && (
                <tr>
                  <td className="td text-faint" colSpan={5}>
                    No locations yet — create your first branch or warehouse.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </section>

        <section className="card space-y-4">
          <h2 className="text-lg font-bold">{editingId ? 'Edit location' : 'New location'}</h2>
          <form onSubmit={(e) => void submit(e)} className="space-y-3">
            <div>
              <label className="label">Name</label>
              <input
                className="input"
                placeholder="Downtown Branch"
                value={draft.name}
                onChange={(e) => set({ name: e.target.value })}
                minLength={2}
                required
              />
            </div>
            <div>
              <label className="label">Type</label>
              <select className="input" value={draft.type} onChange={(e) => set({ type: e.target.value as LocationType })}>
                <option value="BRANCH">Branch (sells)</option>
                <option value="WAREHOUSE">Warehouse (stock only)</option>
              </select>
            </div>
            <div>
              <label className="label">Address (optional)</label>
              <input className="input" value={draft.address} onChange={(e) => set({ address: e.target.value })} />
            </div>
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="btn-primary flex-1">
                {busy ? 'Saving…' : editingId ? 'Save changes' : 'Create location'}
              </button>
              {editingId && (
                <button type="button" className="btn-ghost" onClick={resetForm}>
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
