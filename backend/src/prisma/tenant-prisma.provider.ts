import { Provider } from '@nestjs/common';
import { TenantContextService } from '../common/tenant-context/tenant-context.service';
import { PrismaService } from './prisma.service';
import { createTenantExtension } from './tenant-prisma.extension';

export const TENANT_PRISMA = Symbol('TENANT_PRISMA');

export function buildTenantClient(prisma: PrismaService, tenantContext: TenantContextService) {
  return prisma.$extends(createTenantExtension(() => tenantContext.tenantId));
}

/**
 * TENANT CONTEXT client. Every query issued through this client is
 * automatically rewritten to include the tenant_id from AsyncLocalStorage.
 */
export type TenantPrismaClient = ReturnType<typeof buildTenantClient>;

export const tenantPrismaProvider: Provider = {
  provide: TENANT_PRISMA,
  inject: [PrismaService, TenantContextService],
  useFactory: (prisma: PrismaService, tenantContext: TenantContextService) =>
    buildTenantClient(prisma, tenantContext),
};
