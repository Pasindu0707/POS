import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { RequireAuth, RequireRole } from './components/ProtectedRoute';
import { AppShell } from './layout/AppShell';
import { AdminPanel } from './pages/admin/AdminPanel';
import { Branches } from './pages/Branches';
import { Customers } from './pages/Customers';
import { Discounts } from './pages/Discounts';
import { Employees } from './pages/Employees';
import { GiftCards } from './pages/GiftCards';
import { Inventory } from './pages/Inventory';
import { Stock } from './pages/Stock';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { Reports } from './pages/Reports';
import { SyncAudit } from './pages/SyncAudit';
import { Transactions } from './pages/Transactions';
import { setActiveCurrency } from './lib/money';
import { syncWorker } from './services/sync-worker';
import { useAuthStore } from './stores/auth.store';
import { useNetworkStore } from './stores/network.store';

export function App(): React.ReactElement {
  const accessToken = useAuthStore((s) => s.accessToken);
  const currencyCode = useAuthStore((s) => s.tenant?.currencyCode);

  // Global runtime services: connectivity watcher + background sync engine.
  useEffect(() => {
    const detach = useNetworkStore.getState().startWatching();
    return detach;
  }, []);

  // Restore the shop currency from persisted branding (reload / offline start).
  useEffect(() => {
    setActiveCurrency(currencyCode);
  }, [currencyCode]);

  useEffect(() => {
    if (!accessToken) return;
    syncWorker.start();
    return () => syncWorker.stop();
  }, [accessToken]);

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      {/* Self-service signup is disabled — shops are registered by the platform admin. */}
      <Route path="/signup" element={<Navigate to="/login" replace />} />
      <Route path="/admin" element={<AdminPanel />} />

      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route path="/" element={<Navigate to="/register" replace />} />
        <Route path="/register" element={<Register />} />
        <Route path="/transactions" element={<Transactions />} />
        <Route path="/customers" element={<Customers />} />
        <Route
          path="/inventory"
          element={
            <RequireRole routeKey="inventory">
              <Inventory />
            </RequireRole>
          }
        />
        <Route
          path="/discounts"
          element={
            <RequireRole routeKey="discounts">
              <Discounts />
            </RequireRole>
          }
        />
        <Route
          path="/branches"
          element={
            <RequireRole routeKey="branches">
              <Branches />
            </RequireRole>
          }
        />
        <Route
          path="/stock"
          element={
            <RequireRole routeKey="stock">
              <Stock />
            </RequireRole>
          }
        />
        <Route
          path="/gift-cards"
          element={
            <RequireRole routeKey="gift-cards">
              <GiftCards />
            </RequireRole>
          }
        />
        <Route
          path="/employees"
          element={
            <RequireRole routeKey="employees">
              <Employees />
            </RequireRole>
          }
        />
        <Route
          path="/reports"
          element={
            <RequireRole routeKey="reports">
              <Reports />
            </RequireRole>
          }
        />
        <Route
          path="/sync-audit"
          element={
            <RequireRole routeKey="sync-audit">
              <SyncAudit />
            </RequireRole>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/register" replace />} />
    </Routes>
  );
}
