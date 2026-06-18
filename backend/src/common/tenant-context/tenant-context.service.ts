import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';
import { Role } from '@prisma/client';

export interface AuditSnapshot {
  before?: unknown;
  after?: unknown;
  entityId?: string;
}

export interface TenantStore {
  tenantId?: string;
  userId?: string;
  role?: Role;
  audit?: AuditSnapshot;
}

/**
 * Holds the per-request tenant identity in AsyncLocalStorage so the Prisma
 * tenant extension can read it from anywhere in the call stack without
 * passing it through every method signature.
 */
@Injectable()
export class TenantContextService {
  private readonly als = new AsyncLocalStorage<TenantStore>();

  run<T>(store: TenantStore, callback: () => T): T {
    return this.als.run(store, callback);
  }

  get store(): TenantStore | undefined {
    return this.als.getStore();
  }

  get tenantId(): string | undefined {
    return this.store?.tenantId;
  }

  get userId(): string | undefined {
    return this.store?.userId;
  }

  get role(): Role | undefined {
    return this.store?.role;
  }

  requireTenantId(): string {
    const tenantId = this.tenantId;
    if (!tenantId) {
      throw new UnauthorizedException('Tenant context has not been resolved for this request');
    }
    return tenantId;
  }

  setTenant(tenantId: string, userId?: string, role?: Role): void {
    const store = this.store;
    if (!store) {
      throw new Error('TenantContextService.setTenant called outside of an ALS run() scope');
    }
    store.tenantId = tenantId;
    store.userId = userId;
    store.role = role;
  }

  /** Used by services to hand prior/changed state snapshots to the AuditLogInterceptor. */
  setAuditSnapshot(snapshot: AuditSnapshot): void {
    const store = this.store;
    if (store) {
      store.audit = { ...store.audit, ...snapshot };
    }
  }

  get auditSnapshot(): AuditSnapshot | undefined {
    return this.store?.audit;
  }
}
