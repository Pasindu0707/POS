import type { GiftCard } from '../types';
import { api } from './api';

export async function listGiftCards(): Promise<GiftCard[]> {
  const { data } = await api.get<GiftCard[]>('/gift-cards');
  return data;
}

export async function issueGiftCard(payload: {
  amount: number;
  code?: string;
  customerId?: string;
}): Promise<GiftCard> {
  const { data } = await api.post<GiftCard>('/gift-cards', payload);
  return data;
}

export async function lookupGiftCard(code: string): Promise<GiftCard> {
  const { data } = await api.get<GiftCard>('/gift-cards/lookup', { params: { code } });
  return data;
}

export async function topUpGiftCard(id: string, amount: number): Promise<GiftCard> {
  const { data } = await api.post<GiftCard>(`/gift-cards/${id}/top-up`, { amount });
  return data;
}

export async function deactivateGiftCard(id: string): Promise<GiftCard> {
  const { data } = await api.patch<GiftCard>(`/gift-cards/${id}/deactivate`);
  return data;
}
