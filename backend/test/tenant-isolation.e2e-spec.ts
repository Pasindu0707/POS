/**
 * Integration test proving hard tenant boundaries against a REAL database.
 *
 * Prerequisites: docker compose up -d && npx prisma migrate dev
 * Run with:      npm run test:e2e
 * (Skipped automatically when the database is unreachable.)
 */
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'crypto';
import { TenantContextService } from '../src/common/tenant-context/tenant-context.service';
import { buildTenantClient } from '../src/prisma/tenant-prisma.provider';
import { PrismaService } from '../src/prisma/prisma.service';

const probe = new PrismaClient();
let dbAvailable = false;

beforeAll(async () => {
  try {
    await probe.$queryRaw`SELECT 1`;
    dbAvailable = true;
  } catch {
    // eslint-disable-next-line no-console
    console.warn('Database unreachable — skipping tenant-isolation e2e suite');
  }
});

afterAll(async () => {
  await probe.$disconnect();
});

describe('tenant data isolation (live database)', () => {
  const ctx = new TenantContextService();
  let prisma: PrismaService;
  let db: ReturnType<typeof buildTenantClient>;
  let planId: string;
  let tenantA: string;
  let tenantB: string;

  beforeAll(async () => {
    if (!dbAvailable) return;
    prisma = new PrismaService();
    db = buildTenantClient(prisma, ctx);

    const plan = await prisma.subscriptionPlan.upsert({
      where: { planName: 'E2E-Plan' },
      update: {},
      create: { planName: 'E2E-Plan', maxUsers: 5, maxProducts: 50, monthlyPrice: 1 },
    });
    planId = plan.id;

    const [a, b] = await Promise.all([
      prisma.tenant.create({
        data: { shopName: 'E2E Shop A', subdomain: `e2e-a-${randomUUID().slice(0, 8)}`, planId },
      }),
      prisma.tenant.create({
        data: { shopName: 'E2E Shop B', subdomain: `e2e-b-${randomUUID().slice(0, 8)}`, planId },
      }),
    ]);
    tenantA = a.id;
    tenantB = b.id;
  });

  afterAll(async () => {
    if (!dbAvailable) return;
    await prisma.product.deleteMany({ where: { tenantId: { in: [tenantA, tenantB] } } });
    await prisma.tenant.deleteMany({ where: { id: { in: [tenantA, tenantB] } } });
    await prisma.$disconnect();
  });

  const inTenant = <T>(tenantId: string, fn: () => Promise<T>) =>
    ctx.run({ tenantId }, fn);

  it('writes are stamped with the context tenant and reads never cross tenants', async () => {
    if (!dbAvailable) return;

    await inTenant(tenantA, () =>
      db.product.create({ data: { sku: 'E2E-A-1', name: 'Visible to A only', price: 1 } as never }),
    );

    const seenByA = await inTenant(tenantA, () => db.product.findMany());
    const seenByB = await inTenant(tenantB, () => db.product.findMany());

    expect(seenByA.some((p) => p.sku === 'E2E-A-1')).toBe(true);
    expect(seenByA.every((p) => p.tenantId === tenantA)).toBe(true);
    expect(seenByB).toHaveLength(0);
  });

  it('a spoofed tenantId in the query is overridden by the context', async () => {
    if (!dbAvailable) return;
    const leaked = await inTenant(tenantB, () =>
      db.product.findMany({ where: { tenantId: tenantA } as never }),
    );
    expect(leaked).toHaveLength(0);
  });

  it('queries without a tenant context are refused outright', async () => {
    if (!dbAvailable) return;
    await expect(db.product.findMany()).rejects.toThrow(/no tenant_id in the request context/);
  });
});
