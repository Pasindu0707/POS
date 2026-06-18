import { db, toLocalCustomer } from '../db/pos-database';
import type { ApiCustomer, ApiTransaction, LoyaltyBalance, LoyaltyRedemption } from '../types';
import { api } from './api';

export async function listCustomers(search?: string): Promise<ApiCustomer[]> {
  const { data } = await api.get<ApiCustomer[]>('/customers', {
    params: search ? { search } : {},
  });
  return data;
}

export async function createCustomer(payload: {
  fullName: string;
  email?: string;
  phone?: string;
}): Promise<ApiCustomer> {
  const { data } = await api.post<ApiCustomer>('/customers', payload);
  await db.customers.put(toLocalCustomer(data));
  return data;
}

export async function updateCustomer(
  id: string,
  payload: Partial<{ fullName: string; email: string; phone: string }>,
): Promise<ApiCustomer> {
  const { data } = await api.patch<ApiCustomer>(`/customers/${id}`, payload);
  const cached = await db.customers.get(id);
  await db.customers.put(toLocalCustomer(data, cached?.loyalty_points ?? 0));
  return data;
}

export async function deleteCustomer(id: string): Promise<void> {
  await api.delete(`/customers/${id}`);
  await db.customers.delete(id);
}

export async function purchaseHistory(id: string): Promise<ApiTransaction[]> {
  const { data } = await api.get<ApiTransaction[]>(`/customers/${id}/history`);
  return data;
}

export async function loyaltyBalance(id: string): Promise<LoyaltyBalance> {
  const { data } = await api.get<LoyaltyBalance>(`/customers/${id}/loyalty`);
  await db.customers.update(id, { loyalty_points: data.pointsBalance });
  return data;
}

export async function redeemPoints(
  id: string,
  points: number,
  note?: string,
): Promise<{ redemption: LoyaltyRedemption; balance: LoyaltyBalance }> {
  const { data } = await api.post<{ redemption: LoyaltyRedemption; balance: LoyaltyBalance }>(
    `/customers/${id}/loyalty/redeem`,
    { points, note },
  );
  await db.customers.update(id, { loyalty_points: data.balance.pointsBalance });
  return data;
}
