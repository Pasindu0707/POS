import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { SubscriptionPlan } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { TENANT_PRISMA, TenantPrismaClient } from '../../prisma/tenant-prisma.provider';
import { TenantContextService } from '../../common/tenant-context/tenant-context.service';

/** Enforces the subscription plan quotas of the current tenant. */
@Injectable()
export class PlanLimitsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(TENANT_PRISMA) private readonly db: TenantPrismaClient,
    private readonly tenantContext: TenantContextService,
  ) {}

  async currentPlan(): Promise<SubscriptionPlan> {
    const tenantId = this.tenantContext.requireTenantId();
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      include: { plan: true },
    });
    if (!tenant) throw new NotFoundException('Tenant not found in registry');
    return tenant.plan;
  }

  async assertCanAddUser(): Promise<void> {
    const plan = await this.currentPlan();
    const count = await this.db.user.count({ where: { isActive: true } });
    if (count >= plan.maxUsers) {
      throw new ForbiddenException(
        `Plan "${plan.planName}" allows at most ${plan.maxUsers} active users`,
      );
    }
  }

  async assertCanAddProduct(): Promise<void> {
    const plan = await this.currentPlan();
    const count = await this.db.product.count({ where: { isActive: true } });
    if (count >= plan.maxProducts) {
      throw new ForbiddenException(
        `Plan "${plan.planName}" allows at most ${plan.maxProducts} active products`,
      );
    }
  }

  async assertCanAddLocation(): Promise<void> {
    const plan = await this.currentPlan();
    const count = await this.db.location.count({ where: { isActive: true } });
    if (count >= plan.maxLocations) {
      throw new ForbiddenException(
        `Plan "${plan.planName}" allows at most ${plan.maxLocations} active location(s)`,
      );
    }
  }
}
