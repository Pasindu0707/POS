/**
 * Pure tenant-scoping logic for the Prisma client extension.
 * Kept side-effect free so it can be unit tested in isolation.
 */

/** Models living in the "public" schema that MUST be tenant-scoped. */
export const TENANT_SCOPED_MODELS: ReadonlySet<string> = new Set([
  'User',
  'RefreshToken',
  'Category',
  'Product',
  'Discount',
  'InventoryLog',
  'Transaction',
  'LineItem',
  'Payment',
  'Refund',
  'Shift',
  'AuditLog',
  'Customer',
  'LoyaltyRedemption',
  'Location',
  'BranchStock',
  'StockTransfer',
  'StockTransferItem',
  'GiftCard',
  'GiftCardTxn',
]);

export class TenantContextMissingError extends Error {
  constructor(model: string, operation: string) {
    super(
      `Refusing to execute ${model}.${operation}: no tenant_id in the request context. ` +
        'Tenant-scoped models may only be queried inside a resolved tenant scope.',
    );
    this.name = 'TenantContextMissingError';
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyArgs = Record<string, any>;

/**
 * Rewrites Prisma operation args so every read is filtered by tenantId and
 * every write stamps tenantId. The context value always wins over anything
 * the caller supplied (prevents cross-tenant spoofing).
 */
export function applyTenantScope(operation: string, args: AnyArgs | undefined, tenantId: string): AnyArgs {
  const a: AnyArgs = args ?? {};
  switch (operation) {
    case 'findUnique':
    case 'findUniqueOrThrow':
    case 'findFirst':
    case 'findFirstOrThrow':
    case 'findMany':
    case 'update':
    case 'updateMany':
    case 'delete':
    case 'deleteMany':
    case 'count':
    case 'aggregate':
    case 'groupBy':
      return { ...a, where: { ...(a.where ?? {}), tenantId } };
    case 'create':
      return { ...a, data: { ...(a.data ?? {}), tenantId } };
    case 'createMany':
    case 'createManyAndReturn': {
      const rows = Array.isArray(a.data) ? a.data : [a.data];
      return { ...a, data: rows.map((row: AnyArgs) => ({ ...row, tenantId })) };
    }
    case 'upsert':
      return {
        ...a,
        where: { ...(a.where ?? {}), tenantId },
        create: { ...(a.create ?? {}), tenantId },
        update: a.update,
      };
    default:
      // Unknown/raw operations cannot be scoped automatically — refuse rather than leak.
      throw new TenantContextMissingError('unknown-model', operation);
  }
}
