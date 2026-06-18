import axios, { AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '../stores/auth.store';
import type { AuthResponse } from '../types';

export const API_BASE_URL: string =
  (import.meta.env.VITE_API_URL as string | undefined) ?? '/api/v1';

interface RetriableConfig extends InternalAxiosRequestConfig {
  _retried?: boolean;
}

export const api: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20_000,
});

// ---------- Request: inject Authorization + x-tenant-id on EVERY call ----------

api.interceptors.request.use((config) => {
  const { accessToken, user, pendingTenantId } = useAuthStore.getState();
  if (accessToken && !config.headers.has('Authorization')) {
    config.headers.set('Authorization', `Bearer ${accessToken}`);
  }
  const tenantId = user?.tenantId ?? pendingTenantId;
  if (tenantId && !config.headers.has('x-tenant-id')) {
    config.headers.set('x-tenant-id', tenantId);
  }
  return config;
});

// ---------- Response: transparent single-flight refresh on 401 ----------

let refreshInFlight: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  const { refreshToken, user, pendingTenantId, setTokens, clearSession } = useAuthStore.getState();
  if (!refreshToken) throw new Error('No refresh token available');
  try {
    // Bare axios client: must NOT recurse through these interceptors.
    const { data } = await axios.post<AuthResponse>(
      `${API_BASE_URL}/auth/refresh`,
      { refreshToken },
      { headers: { 'x-tenant-id': user?.tenantId ?? pendingTenantId ?? '' } },
    );
    setTokens(data.accessToken, data.refreshToken);
    return data.accessToken;
  } catch (error) {
    clearSession();
    throw error;
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config as RetriableConfig | undefined;
    const status = error.response?.status;
    const url = config?.url ?? '';
    const isAuthRoute = url.includes('/auth/login') || url.includes('/auth/refresh');

    if (status === 401 && config && !config._retried && !isAuthRoute) {
      config._retried = true;
      try {
        refreshInFlight ??= refreshAccessToken().finally(() => {
          refreshInFlight = null;
        });
        const newToken = await refreshInFlight;
        config.headers.set('Authorization', `Bearer ${newToken}`);
        return api.request(config);
      } catch {
        // Refresh failed — fall through with the original 401.
      }
    }

    // One automated retry for transient network faults on idempotent reads.
    if (!error.response && config && !config._retried && (config.method ?? 'get') === 'get') {
      config._retried = true;
      await new Promise((resolve) => setTimeout(resolve, 800));
      return api.request(config);
    }

    return Promise.reject(error);
  },
);

/** Extract the human-readable message from a NestJS error envelope. */
export function apiErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string | string[] } | undefined;
    if (data?.message) {
      return Array.isArray(data.message) ? data.message.join(', ') : data.message;
    }
    if (!error.response) return 'Network unreachable — operating offline';
    return error.message;
  }
  return error instanceof Error ? error.message : String(error);
}
