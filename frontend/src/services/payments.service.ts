import type { TerminalConnectionToken, TerminalIntent } from '../types';
import { api } from './api';

/**
 * Stripe Terminal adapter. The browser never talks to Stripe directly — the
 * backend brokers connection tokens, PaymentIntents, and settlement so the
 * client only ever exchanges our own transaction UUIDs.
 */
export async function createConnectionToken(): Promise<TerminalConnectionToken> {
  const { data } = await api.post<TerminalConnectionToken>('/payments/terminal/connection-token');
  return data;
}

export async function createTerminalIntent(transactionId: string): Promise<TerminalIntent> {
  const { data } = await api.post<TerminalIntent>('/payments/terminal/intent', { transactionId });
  return data;
}

export async function confirmTerminalPayment(transactionId: string): Promise<{
  payment: { id: string; status: string };
  transaction: { id: string; paymentStatus: string };
}> {
  const { data } = await api.post('/payments/terminal/confirm', { transactionId });
  return data as {
    payment: { id: string; status: string };
    transaction: { id: string; paymentStatus: string };
  };
}

/**
 * Full card flow for an already-created PENDING transaction:
 * connection token → intent → (reader presents card) → confirm.
 * In emulation mode the "reader" step is the backend's test-mode intent
 * auto-confirmation; the adapter simply drives the three endpoints in order.
 */
export async function runCardPaymentFlow(
  transactionId: string,
  onStage?: (stage: 'TOKEN' | 'INTENT' | 'CONFIRM') => void,
): Promise<void> {
  onStage?.('TOKEN');
  await createConnectionToken();
  onStage?.('INTENT');
  await createTerminalIntent(transactionId);
  onStage?.('CONFIRM');
  await confirmTerminalPayment(transactionId);
}
