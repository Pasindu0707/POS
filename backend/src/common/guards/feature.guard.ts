import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantContextService } from '../tenant-context/tenant-context.service';
import { FEATURE_KEY } from '../decorators/requires-feature.decorator';
import { FeatureKey, normalizeFeatures } from '../features/feature-keys';

/**
 * Gates routes annotated with @RequiresFeature(key) to tenants whose plan
 * enables that key. Runs after TenantGuard (which resolves the tenant into the
 * ALS context). Only hits the DB when a route actually requires a feature —
 * un-annotated routes pass straight through.
 */
@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const feature = this.reflector.getAllAndOverride<FeatureKey | undefined>(FEATURE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!feature) return true;

    const tenantId = this.tenantContext.requireTenantId();
    // Plan lives in the admin schema (not tenant-scoped) — read it directly.
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      include: { plan: true },
    });
    const features = normalizeFeatures(tenant?.plan?.features);
    if (!features.includes(feature)) {
      throw new ForbiddenException(
        `Your subscription plan does not include the "${feature}" feature. Upgrade your plan to enable it.`,
      );
    }
    return true;
  }
}
