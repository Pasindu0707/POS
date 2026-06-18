-- CreateEnum
CREATE TYPE "public"."DiscountType" AS ENUM ('PERCENT', 'FIXED');

-- CreateEnum
CREATE TYPE "public"."DiscountScope" AS ENUM ('PRODUCT', 'BILL');

-- AlterTable
ALTER TABLE "public"."products" ADD COLUMN     "discount_id" UUID;

-- CreateTable
CREATE TABLE "public"."discounts" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "public"."DiscountType" NOT NULL,
    "value" DECIMAL(12,2) NOT NULL,
    "scope" "public"."DiscountScope" NOT NULL DEFAULT 'PRODUCT',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "discounts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "discounts_tenant_id_idx" ON "public"."discounts"("tenant_id");

-- AddForeignKey
ALTER TABLE "public"."products" ADD CONSTRAINT "products_discount_id_fkey" FOREIGN KEY ("discount_id") REFERENCES "public"."discounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
