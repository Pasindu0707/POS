import type { AuthBranch, ClockOutResult, Employee, Role, Shift } from '../types';
import { api } from './api';

/** A manager/owner switches the branch they operate from (re-hydrate after). */
export async function switchMyBranch(locationId: string): Promise<AuthBranch> {
  const { data } = await api.patch<AuthBranch>('/employees/me/branch', { locationId });
  return data;
}

export async function listEmployees(): Promise<Employee[]> {
  const { data } = await api.get<Employee[]>('/employees');
  return data;
}

export async function createEmployee(payload: {
  email: string;
  fullName: string;
  password: string;
  role: Exclude<Role, 'OWNER'>;
  locationId?: string;
}): Promise<Employee> {
  const { data } = await api.post<Employee>('/employees', payload);
  return data;
}

export async function updateEmployee(
  id: string,
  patch: Partial<{ fullName: string; role: Exclude<Role, 'OWNER'>; isActive: boolean; locationId: string }>,
): Promise<Employee> {
  const { data } = await api.patch<Employee>(`/employees/${id}`, patch);
  return data;
}

export async function clockIn(): Promise<Shift> {
  const { data } = await api.post<Shift>('/employees/clock-in');
  return data;
}

export async function clockOut(): Promise<ClockOutResult> {
  const { data } = await api.post<ClockOutResult>('/employees/clock-out');
  return data;
}

export async function listShifts(employeeId?: string): Promise<Shift[]> {
  const { data } = await api.get<Shift[]>('/employees/shifts', {
    params: employeeId ? { employeeId } : {},
  });
  return data;
}
