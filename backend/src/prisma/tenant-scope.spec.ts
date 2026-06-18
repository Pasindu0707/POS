import { applyTenantScope, TENANT_SCOPED_MODELS } from './tenant-scope';

const TENANT_A = '11111111-1111-4111-8111-111111111111';
const TENANT_B = '22222222-2222-4222-8222-222222222222';

describe('tenant scoping (Prisma extension core)', () => {
  it('covers every operational model of the public schema', () => {
    for (const model of [
      'User',
      'Product',
      'Category',
      'InventoryLog',
      'Transaction',
      'LineItem',
      'Payment',
      'Refund',
      'Shift',
      'AuditLog',
      'Customer',
      'LoyaltyRedemption',
      'RefreshToken',
    ]) {
      expect(TENANT_SCOPED_MODELS.has(model)).toBe(true);
    }
    // Admin-schema models must NOT be scoped.
    expect(TENANT_SCOPED_MODELS.has('Tenant')).toBe(false);
    expect(TENANT_SCOPED_MODELS.has('SubscriptionPlan')).toBe(false);
  });

  it.each(['findMany', 'findFirst', 'count', 'aggregate', 'groupBy', 'updateMany', 'deleteMany'])(
    'appends tenantId to where for %s',
    (op) => {
      const scoped = applyTenantScope(op, { where: { name: 'x' } }, TENANT_A);
      expect(scoped.where).toEqual({ name: 'x', tenantId: TENANT_A });
    },
  );

  it('appends tenantId to unique lookups (findUnique/update/delete)', () => {
    for (const op of ['findUnique', 'findUniqueOrThrow', 'update', 'delete']) {
      const scoped = applyTenantScope(op, { where: { id: 'abc' } }, TENANT_A);
      expect(scoped.where).toEqual({ id: 'abc', tenantId: TENANT_A });
    }
  });

  it('stamps tenantId on create data', () => {
    const scoped = applyTenantScope('create', { data: { name: 'p' } }, TENANT_A);
    expect(scoped.data).toEqual({ name: 'p', tenantId: TENANT_A });
  });

  it('stamps tenantId on every createMany row', () => {
    const scoped = applyTenantScope('createMany', { data: [{ a: 1 }, { a: 2 }] }, TENANT_A);
    expect(scoped.data).toEqual([
      { a: 1, tenantId: TENANT_A },
      { a: 2, tenantId: TENANT_A },
    ]);
  });

  it('scopes where + create on upsert', () => {
    const scoped = applyTenantScope(
      'upsert',
      { where: { id: 'x' }, create: { name: 'n' }, update: { name: 'n2' } },
      TENANT_A,
    );
    expect(scoped.where).toEqual({ id: 'x', tenantId: TENANT_A });
    expect(scoped.create).toEqual({ name: 'n', tenantId: TENANT_A });
    expect(scoped.update).toEqual({ name: 'n2' });
  });

  it('overrides caller-supplied tenantId — cross-tenant spoofing is impossible', () => {
    const read = applyTenantScope('findMany', { where: { tenantId: TENANT_B } }, TENANT_A);
    expect(read.where.tenantId).toBe(TENANT_A);

    const write = applyTenantScope('create', { data: { tenantId: TENANT_B, name: 'evil' } }, TENANT_A);
    expect(write.data.tenantId).toBe(TENANT_A);
  });

  it('handles missing args/where gracefully', () => {
    expect(applyTenantScope('findMany', undefined, TENANT_A).where).toEqual({ tenantId: TENANT_A });
  });
});
