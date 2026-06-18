import { Prisma } from '@prisma/client';
import {
  applyTenantScope,
  TENANT_SCOPED_MODELS,
  TenantContextMissingError,
} from './tenant-scope';

/**
 * Prisma Client Extension that intercepts every operation against a
 * tenant-scoped model and transparently appends the current tenant_id taken
 * from AsyncLocalStorage. Admin-schema models (Tenant, SubscriptionPlan)
 * pass through untouched.
 */
export function createTenantExtension(getTenantId: () => string | undefined) {
  return Prisma.defineExtension({
    name: 'tenant-isolation',
    query: {
      $allModels: {
        $allOperations({ model, operation, args, query }) {
          if (!model || !TENANT_SCOPED_MODELS.has(model)) {
            return query(args);
          }
          const tenantId = getTenantId();
          if (!tenantId) {
            throw new TenantContextMissingError(model, operation);
          }
          const scopedArgs = applyTenantScope(operation, args as Record<string, unknown>, tenantId);
          return query(scopedArgs as typeof args);
        },
      },
    },
  });
}
