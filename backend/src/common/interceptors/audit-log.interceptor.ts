import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { AUDIT_ACTION_KEY, AuditActionMeta } from '../decorators/audited.decorator';
import { AuthUser } from '../decorators/current-user.decorator';
import { TENANT_PRISMA, TenantPrismaClient } from '../../prisma/tenant-prisma.provider';
import { TenantContextService } from '../tenant-context/tenant-context.service';

/**
 * Global interceptor persisting an append-only audit trail for every route
 * decorated with @Audited(). Captures tenant, acting employee, target entity
 * and a JSONB payload with prior-vs-changed state snapshots supplied by the
 * service layer via TenantContextService.setAuditSnapshot().
 */
@Injectable()
export class AuditLogInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditLogInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly tenantContext: TenantContextService,
    @Inject(TENANT_PRISMA) private readonly db: TenantPrismaClient,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.getAllAndOverride<AuditActionMeta | undefined>(AUDIT_ACTION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!meta) {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest();
    const user: AuthUser | undefined = request.user;
    const params: Record<string, string> = request.params ?? {};
    const body: unknown = request.body;

    return next.handle().pipe(
      tap((result) => {
        const snapshot = this.tenantContext.auditSnapshot;
        const entityId =
          snapshot?.entityId ??
          params.id ??
          (typeof result === 'object' && result !== null && 'id' in result
            ? String((result as { id: unknown }).id)
            : undefined);

        void this.db.auditLog
          .create({
            data: {
              tenantId: this.tenantContext.requireTenantId(),
              employeeId: user?.userId,
              action: meta.action,
              entityType: meta.entityType,
              entityId,
              metadata: {
                requestBody: body ?? null,
                before: snapshot?.before ?? null,
                after: snapshot?.after ?? null,
              } as Prisma.InputJsonValue,
            },
          })
          .catch((err: Error) =>
            this.logger.error(`Failed to persist audit log for ${meta.action}: ${err.message}`),
          );
      }),
    );
  }
}
