import type { ApiTransaction, CheckoutPayload, EngineResult } from '../types';
import { api } from './api';

export async function checkoutOnline(payload: CheckoutPayload): Promise<EngineResult> {
  const { data } = await api.post<EngineResult>('/sales/checkout', payload);
  return data;
}

export async function listTransactions(take = 50): Promise<ApiTransaction[]> {
  const { data } = await api.get<ApiTransaction[]>('/sales/transactions', { params: { take } });
  return data;
}

export async function getTransaction(id: string): Promise<ApiTransaction> {
  const { data } = await api.get<ApiTransaction>(`/sales/transactions/${id}`);
  return data;
}

/** Safe edit of a completed sale — (re)attach or detach the customer only. */
export async function updateTransactionCustomer(
  id: string,
  customerId: string | null,
): Promise<ApiTransaction> {
  const { data } = await api.patch<ApiTransaction>(`/sales/transactions/${id}`, { customerId });
  return data;
}

export async function voidTransaction(id: string, reason: string): Promise<ApiTransaction> {
  const { data } = await api.post<ApiTransaction>(`/sales/transactions/${id}/void`, { reason });
  return data;
}

export async function refundTransaction(
  id: string,
  payload: { reason: string; items: { lineItemId: string; qty: number }[] },
): Promise<ApiTransaction> {
  const { data } = await api.post<ApiTransaction>(`/sales/transactions/${id}/refund`, payload);
  return data;
}
