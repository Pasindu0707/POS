import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiErrorMessage } from '../services/api';
import {
  clockIn,
  clockOut,
  createEmployee,
  listEmployees,
  listShifts,
  updateEmployee,
} from '../services/employees.service';
import { listLocations } from '../services/locations.service';
import { useAuthStore } from '../stores/auth.store';
import type { ClockOutResult, Employee, Location, Shift } from '../types';

export function Employees(): React.ReactElement {
  const user = useAuthStore((s) => s.user);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [clockResult, setClockResult] = useState<ClockOutResult | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const [staff, shiftRows, locs] = await Promise.all([listEmployees(), listShifts(), listLocations()]);
      setEmployees(staff);
      setShifts(shiftRows);
      setLocations(locs);
      setError(null);
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const myOpenShift = shifts.find((s) => s.employeeId === user?.id && s.clockOut === null);

  const handleClockIn = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const shift = await clockIn();
      sessionStorage.setItem('pos-shift-clock-in', shift.clockIn);
      setClockResult(null);
      await refresh();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleClockOut = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      const result = await clockOut();
      sessionStorage.removeItem('pos-shift-clock-in');
      setClockResult(result);
      await refresh();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8 p-8">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Staff & shifts</h1>
          <p className="text-sm text-faint">Clock tracking and team accounts</p>
        </div>
        <div className="flex items-center gap-3">
          {myOpenShift ? (
            <button type="button" className="btn-danger" disabled={busy} onClick={() => void handleClockOut()}>
              ⏹ Clock out
            </button>
          ) : (
            <button type="button" className="btn-success" disabled={busy} onClick={() => void handleClockIn()}>
              ▶ Clock in
            </button>
          )}
        </div>
      </header>

      {myOpenShift && (
        <p className="rounded-xl bg-primary/10 px-4 py-3 text-sm text-primary">
          On the clock since {new Date(myOpenShift.clockIn).toLocaleTimeString()} — keep selling!
        </p>
      )}

      {clockResult && (
        <div className="card flex items-center justify-between">
          <div>
            <p className="font-bold text-success">Shift closed</p>
            <p className="text-sm text-muted">
              {new Date(clockResult.clockIn).toLocaleTimeString()} →{' '}
              {clockResult.clockOut ? new Date(clockResult.clockOut).toLocaleTimeString() : '—'}
            </p>
          </div>
          <p className="text-3xl font-black text-success">
            {Math.floor(clockResult.durationMinutes / 60)}h {clockResult.durationMinutes % 60}m
            <span className="ml-2 text-sm font-medium text-faint">({clockResult.durationMinutes} min)</span>
          </p>
        </div>
      )}

      {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
        <StaffManager
          employees={employees}
          locations={locations}
          onChanged={() => void refresh()}
          canEditRoles={user?.role === 'OWNER'}
        />
        <ShiftHistory shifts={shifts} />
      </div>
    </div>
  );
}

function StaffManager({
  employees,
  locations,
  onChanged,
  canEditRoles,
}: {
  employees: Employee[];
  locations: Location[];
  onChanged: () => void;
  canEditRoles: boolean;
}): React.ReactElement {
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'MANAGER' | 'CASHIER'>('CASHIER');
  const [locationId, setLocationId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createEmployee({
        email: email.trim(),
        fullName: fullName.trim(),
        password,
        role,
        ...(locationId ? { locationId } : {}),
      });
      setEmail('');
      setFullName('');
      setPassword('');
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const changeLocation = async (employee: Employee, newLocationId: string): Promise<void> => {
    setError(null);
    try {
      await updateEmployee(employee.id, { locationId: newLocationId });
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  const toggleActive = async (employee: Employee): Promise<void> => {
    setError(null);
    try {
      await updateEmployee(employee.id, { isActive: !employee.isActive });
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  const changeRole = async (employee: Employee, newRole: 'MANAGER' | 'CASHIER'): Promise<void> => {
    setError(null);
    try {
      await updateEmployee(employee.id, { role: newRole });
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  return (
    <section className="card space-y-4">
      <h2 className="text-lg font-bold">Team ({employees.length})</h2>
      <ul className="space-y-2">
        {employees.map((employee) => (
          <li key={employee.id} className="flex items-center justify-between rounded-xl bg-ground px-4 py-3">
            <div>
              <p className="font-semibold">
                {employee.fullName}
                {!employee.isActive && <span className="ml-2 badge bg-danger-soft text-danger">disabled</span>}
              </p>
              <p className="text-xs text-faint">{employee.email}</p>
              <p className="text-[11px] text-faint">
                🏢 {employee.location?.name ?? <span className="text-warning">no branch</span>}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {canEditRoles && locations.length > 0 && (
                <select
                  className="input !w-auto !px-2 !py-1.5 text-xs"
                  value={employee.locationId ?? ''}
                  onChange={(e) => void changeLocation(employee, e.target.value)}
                >
                  <option value="" disabled>
                    branch…
                  </option>
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              )}
              {employee.role === 'OWNER' ? (
                <span className="badge bg-warning-soft text-warning">OWNER</span>
              ) : canEditRoles ? (
                <select
                  className="input !w-auto !px-2 !py-1.5 text-xs"
                  value={employee.role}
                  onChange={(e) => void changeRole(employee, e.target.value as 'MANAGER' | 'CASHIER')}
                >
                  <option value="MANAGER">MANAGER</option>
                  <option value="CASHIER">CASHIER</option>
                </select>
              ) : (
                <span className="badge bg-hover text-muted">{employee.role}</span>
              )}
              {employee.role !== 'OWNER' && canEditRoles && (
                <button
                  type="button"
                  className={`!px-3 !py-1.5 text-xs ${employee.isActive ? 'btn-danger' : 'btn-success'}`}
                  onClick={() => void toggleActive(employee)}
                >
                  {employee.isActive ? 'Disable' : 'Enable'}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      <form onSubmit={(e) => void submit(e)} className="space-y-3 border-t border-line pt-4">
        <p className="text-sm font-bold text-muted">Add staff member</p>
        <div className="grid grid-cols-2 gap-3">
          <input className="input" placeholder="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} minLength={2} required />
          <input className="input" type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <input className="input" type="password" placeholder="Password (min 8)" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required />
          <select className="input" value={role} onChange={(e) => setRole(e.target.value as 'MANAGER' | 'CASHIER')}>
            <option value="CASHIER">CASHIER</option>
            <option value="MANAGER">MANAGER</option>
          </select>
        </div>
        <div>
          <label className="label">Branch</label>
          <select className="input" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
            <option value="">— assign later —</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.type === 'WAREHOUSE' ? '🏬' : '🏢'} {l.name}
              </option>
            ))}
          </select>
        </div>
        {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
        <button type="submit" disabled={busy} className="btn-primary w-full">
          Create account
        </button>
      </form>
    </section>
  );
}

function ShiftHistory({ shifts }: { shifts: Shift[] }): React.ReactElement {
  return (
    <section className="card">
      <h2 className="mb-4 text-lg font-bold">Shift history</h2>
      <div className="max-h-[560px] overflow-y-auto">
        <table className="w-full">
          <thead className="sticky top-0 bg-card">
            <tr>
              <th className="th">Employee</th>
              <th className="th">Clock in</th>
              <th className="th">Clock out</th>
              <th className="th">Duration</th>
            </tr>
          </thead>
          <tbody>
            {shifts.map((shift) => {
              const minutes = shift.clockOut
                ? Math.round((new Date(shift.clockOut).getTime() - new Date(shift.clockIn).getTime()) / 60_000)
                : null;
              return (
                <tr key={shift.id} className="border-t border-line">
                  <td className="td font-semibold">{shift.employee?.fullName ?? shift.employeeId.slice(0, 8)}</td>
                  <td className="td text-muted">{new Date(shift.clockIn).toLocaleString()}</td>
                  <td className="td text-muted">
                    {shift.clockOut ? (
                      new Date(shift.clockOut).toLocaleString()
                    ) : (
                      <span className="badge bg-success-soft text-success">open</span>
                    )}
                  </td>
                  <td className="td">
                    {minutes !== null ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : '—'}
                  </td>
                </tr>
              );
            })}
            {shifts.length === 0 && (
              <tr>
                <td className="td text-faint" colSpan={4}>
                  No shifts recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
