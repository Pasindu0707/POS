import { Link, useLocation } from 'react-router-dom';
import { ChevronRight, Home } from 'lucide-react';
import { ROUTE_LABELS } from './menu.model';

/** Topbar breadcrumb derived from the current route (Home › Section). */
export function Breadcrumb(): React.ReactElement {
  const { pathname } = useLocation();
  const label = ROUTE_LABELS[pathname];

  return (
    <nav className="topbar-breadcrumb flex items-center gap-1.5 text-sm" aria-label="Breadcrumb">
      <Link to="/register" className="inline-flex items-center" style={{ color: 'var(--text-faint)' }}>
        <Home size={16} />
      </Link>
      {label && (
        <>
          <ChevronRight size={15} style={{ color: 'var(--text-faint)' }} />
          <span className="font-semibold" style={{ color: 'var(--text-color)' }}>
            {label}
          </span>
        </>
      )}
    </nav>
  );
}
