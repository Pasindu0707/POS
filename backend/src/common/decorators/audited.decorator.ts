import { SetMetadata } from '@nestjs/common';

export const AUDIT_ACTION_KEY = 'auditAction';

export interface AuditActionMeta {
  action: string;
  entityType: string;
}

/**
 * Marks a sensitive mutation (void, refund, price adjustment, deletion…)
 * so the global AuditLogInterceptor persists an immutable audit trail entry.
 */
export const Audited = (action: string, entityType: string) =>
  SetMetadata(AUDIT_ACTION_KEY, { action, entityType } satisfies AuditActionMeta);
