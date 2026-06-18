import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { apiErrorMessage } from '../services/api';
import { login } from '../services/auth.service';
import { useAuthStore } from '../stores/auth.store';

export function Login(): React.ReactElement {
  const navigate = useNavigate();
  const location = useLocation();
  const pendingTenantId = useAuthStore((s) => s.pendingTenantId);

  const [tenantId, setTenantId] = useState(pendingTenantId ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await login(tenantId.trim(), email.trim(), password);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from ?? '/register', { replace: true });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid h-screen place-items-center bg-ground p-6">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <span className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-primary text-2xl font-black">
            P
          </span>
          <h1 className="text-2xl font-bold">POS-Client</h1>
          <p className="mt-1 text-sm text-muted">Sign in to your store terminal</p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="card space-y-4">
          <div>
            <label htmlFor="tenant" className="label">
              Store (tenant) ID
            </label>
            <input
              id="tenant"
              className="input font-mono text-xs"
              placeholder="00000000-0000-0000-0000-000000000000"
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
              required
              data-allow-scanner
            />
            <p className="mt-1 text-[11px] text-faint">
              Issued at signup — saved on this terminal after the first login.
            </p>
          </div>
          <div>
            <label htmlFor="email" className="label">
              Email
            </label>
            <input
              id="email"
              type="email"
              className="input"
              placeholder="cashier@your-shop.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              required
            />
          </div>
          <div>
            <label htmlFor="password" className="label">
              Password
            </label>
            <input
              id="password"
              type="password"
              className="input"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              minLength={8}
              required
            />
          </div>

          {error && (
            <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>
          )}

          <button type="submit" disabled={busy} className="btn-primary w-full text-base">
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-muted">
          <Link to="/admin" className="text-faint hover:text-muted">
            Platform admin
          </Link>
        </p>
      </div>
    </div>
  );
}
