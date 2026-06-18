import { db } from '../db/pos-database';
import type {
  CreateDiscountPayload,
  Discount,
  LocalDiscount,
  UpdateDiscountPayload,
} from '../types';
import { api } from './api';

// ---------- Server CRUD (OWNER/MANAGER, online) ----------

export async function listDiscounts(): Promise<Discount[]> {
  const { data } = await api.get<Discount[]>('/discounts');
  return data;
}

export async function createDiscount(payload: CreateDiscountPayload): Promise<Discount> {
  const { data } = await api.post<Discount>('/discounts', payload);
  return data;
}

export async function updateDiscount(id: string, payload: UpdateDiscountPayload): Promise<Discount> {
  const { data } = await api.patch<Discount>(`/discounts/${id}`, payload);
  return data;
}

export async function deleteDiscount(id: string): Promise<void> {
  await api.delete(`/discounts/${id}`);
}

// ---------- Local read (register, offline-capable) ----------

/** Active bill-scope discounts cached in IndexedDB — choices for the cart. */
export async function listLocalBillDiscounts(): Promise<LocalDiscount[]> {
  const all = await db.discounts.where('scope').equals('BILL').toArray();
  return all.filter((d) => d.is_active === 1);
}
