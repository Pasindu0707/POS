import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { formatMoney } from '../../lib/money';
import { apiErrorMessage } from '../../services/api';
import {
  createPlan,
  deletePlan,
  listPublicPlans,
  listTenants,
  onboardTenant,
  updatePlan,
  updateTenant,
} from '../../services/tenants.service';
import { FEATURE_CATALOG } from '../../lib/features';
import type { FeatureKey, OnboardingResult, SubscriptionPlan, Tenant } from '../../types';

const SUBDOMAIN_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])?$/;
const COMMON_CURRENCIES = ['USD', 'EUR', 'GBP', 'LKR', 'INR', 'AUD', 'CAD', 'JPY', 'AED', 'SGD'];

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.readAsDataURL(file);
  });
}

/**
 * Platform back-office. Guarded by the x-admin-api-key header (entered once
 * per session, kept in sessionStorage only — never persisted to disk).
 */
export function AdminPanel(): React.ReactElement {
  const [apiKey, setApiKey] = useState<string>(() => sessionStorage.getItem('pos-admin-key') ?? '');
  const [unlocked, setUnlocked] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);

  const refresh = useCallback(async (key: string): Promise<void> => {
    const [tenantRows, planRows] = await Promise.all([listTenants(key), listPublicPlans()]);
    setTenants(tenantRows);
    setPlans(planRows);
  }, []);

  const unlock = async (event?: FormEvent): Promise<void> => {
    event?.preventDefault();
    setError(null);
    try {
      await refresh(apiKey);
      sessionStorage.setItem('pos-admin-key', apiKey);
      setUnlocked(true);
    } catch (err) {
      setError(apiErrorMessage(err));
      setUnlocked(false);
    }
  };

  useEffect(() => {
    if (apiKey) void unlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!unlocked) {
    return (
      <div className="grid h-screen place-items-center bg-ground p-6">
        <form onSubmit={(e) => void unlock(e)} className="card max-h-[90vh] w-full max-w-md space-y-4 overflow-y-auto">
          <h1 className="text-xl font-bold">Platform administration</h1>
          <p className="text-sm text-muted">
            Enter the platform admin API key to manage tenants and subscription plans.
          </p>
          <input
            type="password"
            className="input font-mono"
            placeholder="x-admin-api-key"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            required
          />
          {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
          <button type="submit" className="btn-primary w-full">Unlock</button>
          <p className="text-center text-sm">
            <Link to="/login" className="text-faint hover:text-muted">← Back to terminal login</Link>
          </p>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ground">
      <header className="flex items-center justify-between border-b border-line px-8 py-5">
        <div>
          <h1 className="text-xl font-bold">Platform administration</h1>
          <p className="text-sm text-faint">Tenant registry & subscription plans</p>
        </div>
        <div className="flex gap-3">
          <button type="button" className="btn-ghost" onClick={() => void refresh(apiKey)}>
            ↻ Refresh
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              sessionStorage.removeItem('pos-admin-key');
              setUnlocked(false);
              setApiKey('');
            }}
          >
            Lock
          </button>
        </div>
      </header>

      <main className="space-y-8 p-8">
        <OnboardShop plans={plans} apiKey={apiKey} onChanged={() => void refresh(apiKey)} />
        <div className="grid grid-cols-1 gap-8 xl:grid-cols-[2fr_1fr]">
          <TenantRegistry tenants={tenants} plans={plans} apiKey={apiKey} onChanged={() => void refresh(apiKey)} />
          <PlanManager plans={plans} apiKey={apiKey} onChanged={() => void refresh(apiKey)} />
        </div>
      </main>
    </div>
  );
}

// ---------- Onboard a new shop ----------

function OnboardShop({
  plans,
  apiKey,
  onChanged,
}: {
  plans: SubscriptionPlan[];
  apiKey: string;
  onChanged: () => void;
}): React.ReactElement {
  const [shopName, setShopName] = useState('');
  const [subdomain, setSubdomain] = useState('');
  const [planId, setPlanId] = useState('');
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [logo, setLogo] = useState<string | null>(null);
  const [ownerFullName, setOwnerFullName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OnboardingResult | null>(null);

  const subdomainValid = subdomain === '' || SUBDOMAIN_PATTERN.test(subdomain);

  const reset = (): void => {
    setShopName('');
    setSubdomain('');
    setCurrencyCode('USD');
    setLogo(null);
    setOwnerFullName('');
    setOwnerEmail('');
    setOwnerPassword('');
  };

  const handleLogo = async (file: File | undefined): Promise<void> => {
    if (!file) {
      setLogo(null);
      return;
    }
    if (file.size > 1_000_000) {
      setError('Logo must be under 1 MB.');
      return;
    }
    setError(null);
    setLogo(await fileToDataUrl(file));
  };

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!SUBDOMAIN_PATTERN.test(subdomain)) {
      setError('Subdomain must be a lowercase DNS-safe slug (letters, digits, hyphens).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const onboarding = await onboardTenant(apiKey, {
        shopName: shopName.trim(),
        subdomain: subdomain.trim(),
        planId,
        currencyCode: currencyCode.trim().toUpperCase(),
        logo,
        ownerFullName: ownerFullName.trim(),
        ownerEmail: ownerEmail.trim(),
        ownerPassword,
      });
      setResult(onboarding);
      reset();
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card space-y-5">
      <div>
        <h2 className="text-lg font-bold">Register a new shop</h2>
        <p className="text-sm text-faint">
          Creates the tenant + its owner account. Self-service signup is disabled — shops are
          onboarded here only.
        </p>
      </div>

      {result && (
        <div className="space-y-2 rounded-xl bg-success-soft px-4 py-3 text-sm">
          <p className="font-bold text-success">✅ {result.tenant.shopName} is live!</p>
          <p className="text-muted">
            Owner login: <span className="font-semibold">{result.owner.email}</span> · share the
            Tenant ID below so terminals can sign in.
          </p>
          <code
            className="block cursor-pointer break-all font-mono text-xs text-primary"
            title="Click to copy"
            onClick={() => void navigator.clipboard.writeText(result.tenant.id)}
          >
            {result.tenant.id}
          </code>
        </div>
      )}

      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Shop name</label>
            <input
              className="input"
              placeholder="Demo Coffee Shop"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              minLength={2}
              required
            />
          </div>
          <div>
            <label className="label">Subdomain</label>
            <input
              className={`input font-mono ${subdomainValid ? '' : 'border-danger'}`}
              placeholder="demo-coffee"
              value={subdomain}
              onChange={(e) => setSubdomain(e.target.value.toLowerCase())}
              required
            />
            {!subdomainValid && (
              <p className="mt-1 text-[11px] text-danger">lowercase letters, digits, hyphens only</p>
            )}
          </div>
          <div>
            <label className="label">Subscription plan</label>
            <select
              className="input"
              value={planId}
              onChange={(e) => setPlanId(e.target.value)}
              required
            >
              <option value="" disabled>
                Select a plan…
              </option>
              {plans.map((plan) => (
                <option key={plan.id} value={plan.id}>
                  {plan.planName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Currency</label>
            <input
              className="input font-mono uppercase"
              list="currency-codes"
              maxLength={3}
              value={currencyCode}
              onChange={(e) => setCurrencyCode(e.target.value.toUpperCase())}
              required
            />
            <datalist id="currency-codes">
              {COMMON_CURRENCIES.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
        </div>

        <div className="flex items-center gap-4">
          {logo ? (
            <img src={logo} alt="logo preview" className="size-14 rounded-xl border border-line object-contain" />
          ) : (
            <span className="grid size-14 place-items-center rounded-xl border border-dashed border-line text-xs text-faint">
              logo
            </span>
          )}
          <div>
            <label className="label">Shop logo (PNG/JPG, optional)</label>
            <input
              type="file"
              accept="image/png,image/jpeg"
              className="text-xs text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-hover file:px-3 file:py-2 file:text-body"
              onChange={(e) => void handleLogo(e.target.files?.[0])}
            />
            {logo && (
              <button type="button" className="ml-2 text-xs text-danger" onClick={() => setLogo(null)}>
                remove
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 border-t border-line pt-4 sm:grid-cols-3">
          <div>
            <label className="label">Owner full name</label>
            <input
              className="input"
              placeholder="Jane Owner"
              value={ownerFullName}
              onChange={(e) => setOwnerFullName(e.target.value)}
              minLength={2}
              required
            />
          </div>
          <div>
            <label className="label">Owner email</label>
            <input
              type="email"
              className="input"
              placeholder="owner@demo-shop.com"
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="label">Owner password (min 8)</label>
            <input
              type="password"
              className="input"
              value={ownerPassword}
              onChange={(e) => setOwnerPassword(e.target.value)}
              minLength={8}
              required
            />
          </div>
        </div>

        {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

        <button type="submit" disabled={busy || !planId} className="btn-primary">
          {busy ? 'Registering…' : 'Register shop'}
        </button>
      </form>
    </section>
  );
}

// ---------- Tenant registry ----------

function TenantRegistry({
  tenants,
  plans,
  apiKey,
  onChanged,
}: {
  tenants: Tenant[];
  plans: SubscriptionPlan[];
  apiKey: string;
  onChanged: () => void;
}): React.ReactElement {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const mutate = async (id: string, patch: Parameters<typeof updateTenant>[2]): Promise<void> => {
    setBusyId(id);
    setError(null);
    try {
      await updateTenant(apiKey, id, patch);
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="card">
      <h2 className="mb-4 text-lg font-bold">Tenants ({tenants.length})</h2>
      {error && <p className="mb-3 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0">
          <thead>
            <tr className="bg-ground/60">
              <th className="th">Shop</th>
              <th className="th">Subdomain</th>
              <th className="th">Tenant ID</th>
              <th className="th">Plan</th>
              <th className="th">Status</th>
              <th className="th">Actions</th>
            </tr>
          </thead>
          <tbody>
            {tenants.map((tenant) => (
              <tr key={tenant.id} className="border-t border-line">
                <td className="td font-semibold">{tenant.shopName}</td>
                <td className="td text-muted">{tenant.subdomain}</td>
                <td className="td">
                  <code
                    className="cursor-pointer font-mono text-[11px] text-primary"
                    title="Click to copy"
                    onClick={() => void navigator.clipboard.writeText(tenant.id)}
                  >
                    {tenant.id.slice(0, 8)}…
                  </code>
                </td>
                <td className="td">
                  <select
                    className="input !w-auto !px-2 !py-1.5 text-xs"
                    value={tenant.planId}
                    disabled={busyId === tenant.id}
                    onChange={(e) => void mutate(tenant.id, { planId: e.target.value })}
                  >
                    {plans.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.planName}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="td">
                  <span
                    className={`badge ${
                      tenant.status === 'ACTIVE'
                        ? 'bg-success-soft text-success'
                        : 'bg-danger-soft text-danger'
                    }`}
                  >
                    {tenant.status}
                  </span>
                </td>
                <td className="td">
                  <button
                    type="button"
                    disabled={busyId === tenant.id}
                    className={tenant.status === 'ACTIVE' ? 'btn-danger !px-3 !py-1.5 text-xs' : 'btn-success !px-3 !py-1.5 text-xs'}
                    onClick={() =>
                      void mutate(tenant.id, {
                        status: tenant.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                      })
                    }
                  >
                    {tenant.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
            {tenants.length === 0 && (
              <tr>
                <td className="td text-faint" colSpan={6}>
                  No tenants onboarded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ---------- Plan manager ----------

interface PlanDraft {
  planName: string;
  maxUsers: string;
  maxProducts: string;
  maxLocations: string;
  features: FeatureKey[];
  monthlyPrice: string;
}

const EMPTY_DRAFT: PlanDraft = {
  planName: '',
  maxUsers: '5',
  maxProducts: '100',
  maxLocations: '1',
  features: [],
  monthlyPrice: '29.99',
};

function PlanManager({
  plans,
  apiKey,
  onChanged,
}: {
  plans: SubscriptionPlan[];
  apiKey: string;
  onChanged: () => void;
}): React.ReactElement {
  const [draft, setDraft] = useState<PlanDraft>(EMPTY_DRAFT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const payload = {
      planName: draft.planName.trim(),
      maxUsers: Number(draft.maxUsers),
      maxProducts: Number(draft.maxProducts),
      maxLocations: Number(draft.maxLocations),
      features: draft.features,
      monthlyPrice: Number(draft.monthlyPrice),
    };
    try {
      if (editingId) {
        await updatePlan(apiKey, editingId, payload);
      } else {
        await createPlan(apiKey, payload);
      }
      setDraft(EMPTY_DRAFT);
      setEditingId(null);
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string): Promise<void> => {
    if (!window.confirm('Delete this plan? Only unused plans can be removed.')) return;
    setError(null);
    try {
      await deletePlan(apiKey, id);
      onChanged();
    } catch (err) {
      setError(apiErrorMessage(err));
    }
  };

  return (
    <section className="card space-y-5">
      <h2 className="text-lg font-bold">Subscription plans</h2>

      <div className="space-y-2">
        {plans.map((plan) => (
          <div key={plan.id} className="flex items-center justify-between rounded-xl bg-ground px-4 py-3">
            <div className="min-w-0">
              <p className="font-semibold">{plan.planName}</p>
              <p className="text-xs text-faint">
                {plan.maxUsers} users · {plan.maxProducts} products · {plan.maxLocations} location(s) ·{' '}
                {formatMoney(plan.monthlyPrice)}/mo
              </p>
              <p className="mt-0.5 truncate text-[11px] text-faint">
                {plan.features.length > 0
                  ? `${plan.features.length} premium feature(s)`
                  : 'Essentials baseline (no premium features)'}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                className="btn-ghost !px-3 !py-1.5 text-xs"
                onClick={() => {
                  setEditingId(plan.id);
                  setDraft({
                    planName: plan.planName,
                    maxUsers: String(plan.maxUsers),
                    maxProducts: String(plan.maxProducts),
                    maxLocations: String(plan.maxLocations),
                    features: plan.features ?? [],
                    monthlyPrice: plan.monthlyPrice,
                  });
                }}
              >
                Edit
              </button>
              <button
                type="button"
                className="btn-danger !px-3 !py-1.5 text-xs"
                onClick={() => void remove(plan.id)}
              >
                Delete
              </button>
            </div>
          </div>
        ))}
        {plans.length === 0 && <p className="text-sm text-faint">No plans yet — create the first one below.</p>}
      </div>

      <form onSubmit={(e) => void submit(e)} className="space-y-3 border-t border-line pt-4">
        <p className="text-sm font-bold text-muted">{editingId ? 'Edit plan' : 'New plan'}</p>
        <input
          className="input"
          placeholder="Plan name (e.g. Starter)"
          value={draft.planName}
          onChange={(e) => setDraft({ ...draft, planName: e.target.value })}
          required
        />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <label className="label">Max users</label>
            <input
              type="number"
              min={1}
              className="input"
              value={draft.maxUsers}
              onChange={(e) => setDraft({ ...draft, maxUsers: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="label">Max products</label>
            <input
              type="number"
              min={1}
              className="input"
              value={draft.maxProducts}
              onChange={(e) => setDraft({ ...draft, maxProducts: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="label">Max locations</label>
            <input
              type="number"
              min={1}
              className="input"
              value={draft.maxLocations}
              onChange={(e) => setDraft({ ...draft, maxLocations: e.target.value })}
              required
            />
          </div>
          <div>
            <label className="label">$ / month</label>
            <input
              type="number"
              min={0}
              step="0.01"
              className="input"
              value={draft.monthlyPrice}
              onChange={(e) => setDraft({ ...draft, monthlyPrice: e.target.value })}
              required
            />
          </div>
        </div>

        <div>
          <label className="label">Premium features</label>
          <div className="grid grid-cols-1 gap-1.5 rounded-xl bg-ground p-3 sm:grid-cols-2">
            {FEATURE_CATALOG.map((feature) => {
              const checked = draft.features.includes(feature.key);
              return (
                <label key={feature.key} className="flex cursor-pointer items-center gap-2 text-xs text-muted">
                  <input
                    type="checkbox"
                    className="size-3.5 accent-primary"
                    checked={checked}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        features: e.target.checked
                          ? [...draft.features, feature.key]
                          : draft.features.filter((k) => k !== feature.key),
                      })
                    }
                  />
                  <span className="truncate">{feature.label}</span>
                  <span className="ml-auto shrink-0 text-[10px] text-faint">{feature.tier}</span>
                </label>
              );
            })}
          </div>
        </div>
        {error && <p className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className="btn-primary flex-1">
            {editingId ? 'Save changes' : 'Create plan'}
          </button>
          {editingId && (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setEditingId(null);
                setDraft(EMPTY_DRAFT);
              }}
            >
              Cancel
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
