import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TenantStatus } from '@prisma/client';
import { Request } from 'express';
import { AuthUser } from '../decorators/current-user.decorator';
import { SKIP_TENANT_KEY } from '../decorators/skip-tenant.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantContextService } from '../tenant-context/tenant-context.service';

interface TenantCacheEntry {
  status: TenantStatus;
  cachedAt: number;
}

const TENANT_CACHE_TTL_MS = 30_000;

/**
 * Resolves the tenant for the request (JWT claim first, x-tenant-id header
 * for unauthenticated routes such as /auth/login), validates it against the
 * admin tenant registry and publishes it into AsyncLocalStorage for the
 * Prisma tenant extension.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  private readonly cache = new Map<string, TenantCacheEntry>();

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_TENANT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const headerTenantId = this.headerValue(request, 'x-tenant-id');
    const jwtTenantId = request.user?.tenantId;

    if (jwtTenantId && headerTenantId && jwtTenantId !== headerTenantId) {
      throw new ForbiddenException('x-tenant-id header does not match the authenticated tenant');
    }

    const tenantId = jwtTenantId ?? headerTenantId;
    if (!tenantId) {
      throw new UnauthorizedException(
        'Tenant not resolvable: provide an x-tenant-id header or an authenticated token',
      );
    }

    const status = await this.lookupStatus(tenantId);
    if (!status) {
      throw new UnauthorizedException('Unknown tenant');
    }
    if (status !== TenantStatus.ACTIVE) {
      throw new ForbiddenException('Tenant subscription is suspended');
    }

    this.tenantContext.setTenant(tenantId, request.user?.userId, request.user?.role);
    return true;
  }

  private headerValue(request: Request, name: string): string | undefined {
    const value = request.headers[name];
    return Array.isArray(value) ? value[0] : value;
  }

  private async lookupStatus(tenantId: string): Promise<TenantStatus | undefined> {
    const cached = this.cache.get(tenantId);
    if (cached && Date.now() - cached.cachedAt < TENANT_CACHE_TTL_MS) {
      return cached.status;
    }
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { status: true },
    });
    if (!tenant) {
      return undefined;
    }
    this.cache.set(tenantId, { status: tenant.status, cachedAt: Date.now() });
    return tenant.status;
  }
}
