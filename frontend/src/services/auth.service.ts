import { clearLocalData } from '../db/pos-database';
import { setActiveCurrency } from '../lib/money';
import { useAuthStore } from '../stores/auth.store';
import { useCartStore } from '../stores/cart.store';
import type { AuthResponse } from '../types';
import { api } from './api';

export async function login(tenantId: string, email: string, password: string): Promise<AuthResponse> {
  useAuthStore.getState().setPendingTenantId(tenantId);
  const { data } = await api.post<AuthResponse>(
    '/auth/login',
    { email, password },
    { headers: { 'x-tenant-id': tenantId } },
  );
  useAuthStore.getState().setSession(data);
  setActiveCurrency(data.tenant?.currencyCode);
  return data;
}

export async function logout(): Promise<void> {
  try {
    await api.post('/auth/logout');
  } catch {
    // Token may already be dead — local teardown still proceeds.
  }
  useAuthStore.getState().clearSession();
  useCartStore.getState().clear();
  await clearLocalData();
}
