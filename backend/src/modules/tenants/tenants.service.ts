import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role, SubscriptionPlan, Tenant } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { normalizeFeatures } from '../../common/features/feature-keys';
import { AuthService } from '../auth/auth.service';
import { CreatePlanDto } from './dto/create-plan.dto';
import { OnboardTenantDto } from './dto/onboard-tenant.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';

export interface OnboardingResult {
  tenant: Tenant;
  owner: { id: string; email: string; role: Role };
}

/**
 * Operates exclusively on the ADMIN context (admin schema) plus the single
 * controlled cross-context write of the onboarding transaction.
 */
@Injectable()
export class TenantsService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------- Subscription plans ----------

  createPlan(dto: CreatePlanDto): Promise<SubscriptionPlan> {
    return this.prisma.subscriptionPlan.create({
      data: {
        planName: dto.planName,
        maxUsers: dto.maxUsers,
        maxProducts: dto.maxProducts,
        maxLocations: dto.maxLocations ?? 1,
        features: normalizeFeatures(dto.features),
        monthlyPrice: new Prisma.Decimal(dto.monthlyPrice),
      },
    });
  }

  listPlans(): Promise<SubscriptionPlan[]> {
    return this.prisma.subscriptionPlan.findMany({ orderBy: { monthlyPrice: 'asc' } });
  }

  async updatePlan(id: string, dto: UpdatePlanDto): Promise<SubscriptionPlan> {
    await this.requirePlan(id);
    return this.prisma.subscriptionPlan.update({
      where: { id },
      data: {
        ...(dto.planName !== undefined && { planName: dto.planName }),
        ...(dto.maxUsers !== undefined && { maxUsers: dto.maxUsers }),
        ...(dto.maxProducts !== undefined && { maxProducts: dto.maxProducts }),
        ...(dto.maxLocations !== undefined && { maxLocations: dto.maxLocations }),
        ...(dto.features !== undefined && { features: normalizeFeatures(dto.features) }),
        ...(dto.monthlyPrice !== undefined && { monthlyPrice: new Prisma.Decimal(dto.monthlyPrice) }),
      },
    });
  }

  async deletePlan(id: string): Promise<SubscriptionPlan> {
    await this.requirePlan(id);
    const inUse = await this.prisma.tenant.count({ where: { planId: id } });
    if (inUse > 0) {
      throw new ConflictException('Plan is assigned to active tenants and cannot be deleted');
    }
    return this.prisma.subscriptionPlan.delete({ where: { id } });
  }

  // ---------- Tenant registry ----------

  listTenants(): Promise<Tenant[]> {
    return this.prisma.tenant.findMany({ include: { plan: true }, orderBy: { createdAt: 'desc' } });
  }

  async getTenant(id: string): Promise<Tenant> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id }, include: { plan: true } });
    if (!tenant) throw new NotFoundException('Tenant not found');
    return tenant;
  }

  async updateTenant(id: string, dto: UpdateTenantDto): Promise<Tenant> {
    await this.getTenant(id);
    if (dto.planId) await this.requirePlan(dto.planId);
    return this.prisma.tenant.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.currencyCode !== undefined && { currencyCode: dto.currencyCode.toUpperCase() }),
      },
    });
  }

  // ---------- Onboarding (atomic tenant + owner) ----------

  async onboard(dto: OnboardTenantDto): Promise<OnboardingResult> {
    await this.requirePlan(dto.planId);

    const existing = await this.prisma.tenant.findUnique({ where: { subdomain: dto.subdomain } });
    if (existing) {
      throw new ConflictException(`Subdomain "${dto.subdomain}" is already taken`);
    }

    const passwordHash = await AuthService.hashPassword(dto.ownerPassword);

    // Single atomic transaction across both schemas: tenant registry row
    // (admin) + the owner account (public). Uses the admin-context client on
    // purpose — there is no tenant ALS scope yet, and the tenant_id is
    // assigned explicitly from the freshly created tenant.
    return this.prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.create({
        data: {
          shopName: dto.shopName,
          subdomain: dto.subdomain,
          planId: dto.planId,
          currencyCode: (dto.currencyCode ?? 'USD').toUpperCase(),
          logo: dto.logo ?? null,
        },
      });
      const owner = await tx.user.create({
        data: {
          tenantId: tenant.id,
          email: dto.ownerEmail.toLowerCase(),
          passwordHash,
          fullName: dto.ownerFullName,
          role: Role.OWNER,
        },
        select: { id: true, email: true, role: true },
      });
      return { tenant, owner };
    });
  }

  private async requirePlan(planId: string): Promise<SubscriptionPlan> {
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { id: planId } });
    if (!plan) throw new BadRequestException('Subscription plan does not exist');
    return plan;
  }
}
