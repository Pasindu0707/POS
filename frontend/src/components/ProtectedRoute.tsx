import { Navigate, useLocation } from 'react-router-dom';
import { canAccess, ROUTE_PERMISSIONS, useAuthStore } from '../stores/auth.store';
import { FEATURE_LABELS, NAV_FEATURE_REQUIREMENTS } from '../lib/features';

export function RequireAuth({ children }: { children: React.ReactElement }): React.ReactElement {
  const accessToken = useAuthStore((s) => s.accessToken);
  const location = useLocation();
  if (!accessToken) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return children;
}

export function RequireRole({
  routeKey,
  children,
}: {
  routeKey: keyof typeof ROUTE_PERMISSIONS;
  children: React.ReactElement;
}): React.ReactElement {
  const role = useAuthStore((s) => s.user?.role);
  const plan = useAuthStore((s) => s.plan);
  if (!canAccess(role, routeKey)) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-12">
        <span className="text-5xl">🔒</span>
        <h2 className="text-xl font-bold text-body">Access restricted</h2>
        <p className="text-sm text-muted">
          Your role {role ? `(${role})` : ''} does not grant access to this area. Ask an owner or
          manager.
        </p>
      </div>
    );
  }

  // Feature gate: the route's role is satisfied but the plan lacks the feature.
  const requiredFeature = NAV_FEATURE_REQUIREMENTS[routeKey];
  if (requiredFeature && !(plan?.features.includes(requiredFeature) ?? false)) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-12 text-center">
        <span className="text-5xl">⭐</span>
        <h2 className="text-xl font-bold text-body">Upgrade to unlock {FEATURE_LABELS[requiredFeature]}</h2>
        <p className="max-w-md text-sm text-muted">
          {FEATURE_LABELS[requiredFeature]} isn’t included in your{' '}
          <span className="font-semibold text-muted">{plan?.planName ?? 'current'}</span> plan.
          Contact your platform administrator to upgrade.
        </p>
      </div>
    );
  }

  return children;
}
