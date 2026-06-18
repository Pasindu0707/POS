-- CreateEnum
CREATE TYPE "public"."LocationType" AS ENUM ('BRANCH', 'WAREHOUSE');

-- AlterTable
ALTER TABLE "public"."inventory_logs" ADD COLUMN     "location_id" UUID;

-- AlterTable
ALTER TABLE "public"."transactions" ADD COLUMN     "branch_id" UUID;

-- AlterTable
ALTER TABLE "public"."users" ADD COLUMN     "location_id" UUID;

-- CreateTable
CREATE TABLE "public"."locations" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "public"."LocationType" NOT NULL DEFAULT 'BRANCH',
    "address" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."branch_stock" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "location_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "qty" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "branch_stock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."stock_transfers" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "from_location_id" UUID NOT NULL,
    "to_location_id" UUID NOT NULL,
    "employee_id" UUID,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."stock_transfer_items" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "transfer_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "qty" INTEGER NOT NULL,

    CONSTRAINT "stock_transfer_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "locations_tenant_id_idx" ON "public"."locations"("tenant_id");

-- CreateIndex
CREATE INDEX "branch_stock_tenant_id_location_id_idx" ON "public"."branch_stock"("tenant_id", "location_id");

-- CreateIndex
CREATE INDEX "branch_stock_tenant_id_product_id_idx" ON "public"."branch_stock"("tenant_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "branch_stock_location_id_product_id_key" ON "public"."branch_stock"("location_id", "product_id");

-- CreateIndex
CREATE INDEX "stock_transfers_tenant_id_created_at_idx" ON "public"."stock_transfers"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_transfer_items_tenant_id_transfer_id_idx" ON "public"."stock_transfer_items"("tenant_id", "transfer_id");

-- AddForeignKey
ALTER TABLE "public"."users" ADD CONSTRAINT "users_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."branch_stock" ADD CONSTRAINT "branch_stock_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "public"."locations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."branch_stock" ADD CONSTRAINT "branch_stock_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."stock_transfers" ADD CONSTRAINT "stock_transfers_from_location_id_fkey" FOREIGN KEY ("from_location_id") REFERENCES "public"."locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."stock_transfers" ADD CONSTRAINT "stock_transfers_to_location_id_fkey" FOREIGN KEY ("to_location_id") REFERENCES "public"."locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "public"."stock_transfers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================
-- Data backfill: give every existing tenant a "Main Branch",
-- move each product's existing stock into it, and point existing
-- users + transactions at that branch so nothing breaks.
-- ============================================================

-- 1. One Main Branch per tenant.
INSERT INTO "public"."locations" ("id", "tenant_id", "name", "type", "is_active", "created_at")
SELECT gen_random_uuid(), t."id", 'Main Branch', 'BRANCH', true, now()
FROM "admin"."tenants" t;

-- 2. Seed per-branch stock from each product's current stock_qty.
INSERT INTO "public"."branch_stock" ("id", "tenant_id", "location_id", "product_id", "qty", "updated_at")
SELECT gen_random_uuid(), p."tenant_id", l."id", p."id", p."stock_qty", now()
FROM "public"."products" p
JOIN "public"."locations" l ON l."tenant_id" = p."tenant_id" AND l."name" = 'Main Branch';

-- 3. Assign every existing user to their tenant's Main Branch.
UPDATE "public"."users" u
SET "location_id" = l."id"
FROM "public"."locations" l
WHERE l."tenant_id" = u."tenant_id" AND l."name" = 'Main Branch';

-- 4. Stamp historical transactions with the Main Branch.
UPDATE "public"."transactions" tx
SET "branch_id" = l."id"
FROM "public"."locations" l
WHERE l."tenant_id" = tx."tenant_id" AND l."name" = 'Main Branch';
