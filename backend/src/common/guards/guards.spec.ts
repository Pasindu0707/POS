import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role, TenantStatus } from '@prisma/client';
import { RolesGuard } from './roles.guard';
import { TenantGuard } from './tenant.guard';
import { TenantContextService } from '../tenant-context/tenant-context.service';
import { PrismaService } from '../../prisma/prisma.service';

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';

function mockContext(request: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const reflector = new Reflector();
  const guard = new RolesGuard(reflector);

  it('allows when no roles are required', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(undefined);
    expect(guard.canActivate(mockContext({ user: { role: Role.CASHIER } }))).toBe(true);
  });

  it('allows a matching role', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([Role.OWNER, Role.MANAGER]);
    expect(guard.canActivate(mockContext({ user: { role: Role.MANAGER } }))).toBe(true);
  });

  it('rejects an insufficient role', () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue([Role.OWNER]);
    expect(() => guard.canActivate(mockContext({ user: { role: Role.CASHIER } }))).toThrow(
      ForbiddenException,
    );
  });
});

describe('TenantGuard', () => {
  let tenantContext: TenantContextService;
  let prisma: { tenant: { findUnique: jest.Mock } };
  let reflector: Reflector;
  let guard: TenantGuard;

  beforeEach(() => {
    tenantContext = new TenantContextService();
    prisma = { tenant: { findUnique: jest.fn() } };
    reflector = new Reflector();
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    guard = new TenantGuard(reflector, prisma as unknown as PrismaService, tenantContext);
  });

  const activate = (request: Record<string, unknown>) =>
    tenantContext.run({}, () => guard.canActivate(mockContext(request)));

  it('rejects when no tenant is resolvable', async () => {
    await expect(activate({ headers: {} })).rejects.toThrow(UnauthorizedException);
  });

  it('rejects a header/JWT tenant mismatch', async () => {
    await expect(
      activate({
        headers: { 'x-tenant-id': TENANT_B },
        user: { tenantId: TENANT_A, userId: 'u1', role: Role.OWNER },
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects suspended tenants', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ status: TenantStatus.SUSPENDED });
    await expect(activate({ headers: { 'x-tenant-id': TENANT_A } })).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('rejects unknown tenants', async () => {
    prisma.tenant.findUnique.mockResolvedValue(null);
    await expect(activate({ headers: { 'x-tenant-id': TENANT_A } })).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('publishes an active tenant into the ALS context', async () => {
    prisma.tenant.findUnique.mockResolvedValue({ status: TenantStatus.ACTIVE });
    await tenantContext.run({}, async () => {
      const ok = await guard.canActivate(
        mockContext({
          headers: {},
          user: { tenantId: TENANT_A, userId: 'u1', role: Role.OWNER },
        }),
      );
      expect(ok).toBe(true);
      expect(tenantContext.tenantId).toBe(TENANT_A);
      expect(tenantContext.userId).toBe('u1');
    });
  });
});
