import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Login } from './Login';
import { useAuthStore } from '../stores/auth.store';
import type { AuthResponse } from '../types';

// Mock the auth service so we exercise ONLY the component's redirect logic.
vi.mock('../services/auth.service', () => ({
  login: vi.fn(async () => {
    const session: AuthResponse = {
      accessToken: 'access',
      refreshToken: 'refresh',
      user: { id: 'u1', email: 'owner@demo-shop.com', fullName: 'Jane', role: 'OWNER', tenantId: 't1' },
      tenant: { id: 't1', shopName: 'Demo', currencyCode: 'USD', logo: null },
      branch: null,
      config: { loyaltyRedeemPointsPerCurrency: 100 },
      plan: { planName: 'Growth', features: [], maxUsers: 25, maxProducts: 10000, maxLocations: 10 },
    };
    useAuthStore.getState().setSession(session);
    return session;
  }),
}));

describe('Login redirect', () => {
  beforeEach(() => {
    useAuthStore.getState().clearSession();
  });

  it('navigates into the app on successful login', async () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<div>REGISTER SCREEN</div>} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText(/Store \(tenant\) ID/i), { target: { value: 't1' } });
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: 'owner@demo-shop.com' } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'Sup3rSecret!' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    await waitFor(() => expect(screen.getByText('REGISTER SCREEN')).toBeInTheDocument());
  });
});
