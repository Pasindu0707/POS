/**
 * Seeds a subscription plan, a demo tenant, its owner + cashier, categories
 * and products so the API is explorable immediately after `prisma migrate`.
 *
 * Run with: npm run prisma:seed
 */
import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// "Unlimited" sentinel for the integer quota columns (mirrors UNLIMITED in
// src/common/features/feature-keys.ts). Large enough never to be reached.
const UNLIMITED = 1_000_000;

// Premium feature keys (see src/common/features/feature-keys.ts).
const GROWTH_FEATURES = [
  'multi-branch',
  'gift-cards',
  'loyalty',
  'tax-engine',
  'promotions',
  'purchasing',
  'variants',
  'customer-display',
  'digital-receipts',
];
const ENTERPRISE_FEATURES = [
  ...GROWTH_FEATURES,
  'custom-roles',
  'api-webhooks',
  'multi-currency',
  'accounting-export',
];

async function main(): Promise<void> {
  // Three default tiers. Essentials = small business baseline (no premium
  // features); Growth = medium (multi-branch + revenue features); Enterprise =
  // large (everything + platform/integrations). See ROADMAP.md "Phase 0".
  await prisma.subscriptionPlan.upsert({
    where: { planName: 'Essentials' },
    update: { maxUsers: 3, maxProducts: 500, maxLocations: 1, features: [], monthlyPrice: 29.99 },
    create: {
      planName: 'Essentials',
      maxUsers: 3,
      maxProducts: 500,
      maxLocations: 1,
      features: [],
      monthlyPrice: 29.99,
    },
  });

  const growth = await prisma.subscriptionPlan.upsert({
    where: { planName: 'Growth' },
    update: { maxUsers: 25, maxProducts: 10_000, maxLocations: 10, features: GROWTH_FEATURES, monthlyPrice: 79.99 },
    create: {
      planName: 'Growth',
      maxUsers: 25,
      maxProducts: 10_000,
      maxLocations: 10,
      features: GROWTH_FEATURES,
      monthlyPrice: 79.99,
    },
  });

  await prisma.subscriptionPlan.upsert({
    where: { planName: 'Enterprise' },
    update: {
      maxUsers: UNLIMITED,
      maxProducts: UNLIMITED,
      maxLocations: UNLIMITED,
      features: ENTERPRISE_FEATURES,
      monthlyPrice: 249.99,
    },
    create: {
      planName: 'Enterprise',
      maxUsers: UNLIMITED,
      maxProducts: UNLIMITED,
      maxLocations: UNLIMITED,
      features: ENTERPRISE_FEATURES,
      monthlyPrice: 249.99,
    },
  });

  // Demo tenant runs on Growth so the seeded multi-branch / gift-card flows
  // remain explorable out of the box.
  const tenant = await prisma.tenant.upsert({
    where: { subdomain: 'demo-coffee' },
    update: {},
    create: {
      shopName: 'Demo Coffee Shop',
      subdomain: 'demo-coffee',
      planId: growth.id,
    },
  });

  const passwordHash = await bcrypt.hash('Sup3rSecret!', 12);

  const owner = await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'owner@demo-shop.com' } },
    update: {},
    create: {
      tenantId: tenant.id,
      email: 'owner@demo-shop.com',
      passwordHash,
      fullName: 'Jane Owner',
      role: Role.OWNER,
    },
  });

  await prisma.user.upsert({
    where: { tenantId_email: { tenantId: tenant.id, email: 'cashier@demo-shop.com' } },
    update: {},
    create: {
      tenantId: tenant.id,
      email: 'cashier@demo-shop.com',
      passwordHash,
      fullName: 'John Cashier',
      role: Role.CASHIER,
    },
  });

  const beverages = await prisma.category.upsert({
    where: { tenantId_name: { tenantId: tenant.id, name: 'Beverages' } },
    update: {},
    create: { tenantId: tenant.id, name: 'Beverages' },
  });

  const products = [
    { sku: 'SKU-ESP-001', name: 'Espresso (double)', price: 3.5, taxRate: 0.08, costPrice: 0.8, stockQty: 100, lowStockThreshold: 10 },
    { sku: 'SKU-LAT-001', name: 'Latte', price: 4.75, taxRate: 0.08, costPrice: 1.1, stockQty: 80, lowStockThreshold: 10 },
    { sku: 'SKU-CRO-001', name: 'Butter Croissant', price: 3.25, taxRate: 0.08, costPrice: 1.0, stockQty: 40, lowStockThreshold: 5 },
  ];
  for (const p of products) {
    await prisma.product.upsert({
      where: { tenantId_sku: { tenantId: tenant.id, sku: p.sku } },
      update: {},
      create: { ...p, tenantId: tenant.id, categoryId: beverages.id },
    });
  }

  // eslint-disable-next-line no-console
  console.log('Seed complete:');
  // eslint-disable-next-line no-console
  console.log(`  tenant id   : ${tenant.id}`);
  // eslint-disable-next-line no-console
  console.log(`  owner login : owner@demo-shop.com / Sup3rSecret! (owner id ${owner.id})`);
  // eslint-disable-next-line no-console
  console.log(`  cashier     : cashier@demo-shop.com / Sup3rSecret!`);
}

main()
  .catch((err) => {
    // eslint-disable-next-line no-console
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
