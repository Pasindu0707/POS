import axios from 'axios';
import type {
  FeatureKey,
  OnboardTenantPayload,
  OnboardingResult,
  SubscriptionPlan,
  Tenant,
  TenantStatus,
} from '../types';
import { API_BASE_URL } from './api';

export interface PlanPayload {
  planName: string;
  maxUsers: number;
  maxProducts: number;
  maxLocations: number;
  features: FeatureKey[];
  monthlyPrice: number;
}

/**
 * Control-plane client. These routes live OUTSIDE tenant auth:
 *  - onboarding + public plan list are anonymous,
 *  - the back-office registry is guarded by x-admin-api-key.
 * A bare axios instance avoids leaking tenant headers into admin calls.
 */
const adminApi = axios.create({ baseURL: API_BASE_URL, timeout: 20_000 });

// ---------- Plans (used by the admin onboarding form) ----------

export async function listPublicPlans(): Promise<SubscriptionPlan[]> {
  const { data } = await adminApi.get<SubscriptionPlan[]>('/tenants/plans/public');
  return data;
}

// ---------- Platform back-office (x-admin-api-key) ----------

function adminHeaders(apiKey: string): { headers: { 'x-admin-api-key': string } } {
  return { headers: { 'x-admin-api-key': apiKey } };
}

export async function onboardTenant(
  apiKey: string,
  payload: OnboardTenantPayload,
): Promise<OnboardingResult> {
  const { data } = await adminApi.post<OnboardingResult>(
    '/tenants/onboard',
    payload,
    adminHeaders(apiKey),
  );
  return data;
}

export async function listTenants(apiKey: string): Promise<Tenant[]> {
  const { data } = await adminApi.get<Tenant[]>('/tenants', adminHeaders(apiKey));
  return data;
}

export async function getTenant(apiKey: string, id: string): Promise<Tenant> {
  const { data } = await adminApi.get<Tenant>(`/tenants/${id}`, adminHeaders(apiKey));
  return data;
}

export async function updateTenant(
  apiKey: string,
  id: string,
  patch: { shopName?: string; status?: TenantStatus; planId?: string; currencyCode?: string; logo?: string | null },
): Promise<Tenant> {
  const { data } = await adminApi.patch<Tenant>(`/tenants/${id}`, patch, adminHeaders(apiKey));
  return data;
}

export async function createPlan(
  apiKey: string,
  plan: PlanPayload,
): Promise<SubscriptionPlan> {
  const { data } = await adminApi.post<SubscriptionPlan>('/tenants/plans', plan, adminHeaders(apiKey));
  return data;
}

export async function updatePlan(
  apiKey: string,
  id: string,
  patch: Partial<PlanPayload>,
): Promise<SubscriptionPlan> {
  const { data } = await adminApi.patch<SubscriptionPlan>(
    `/tenants/plans/${id}`,
    patch,
    adminHeaders(apiKey),
  );
  return data;
}

export async function deletePlan(apiKey: string, id: string): Promise<SubscriptionPlan> {
  const { data } = await adminApi.delete<SubscriptionPlan>(`/tenants/plans/${id}`, adminHeaders(apiKey));
  return data;
}
