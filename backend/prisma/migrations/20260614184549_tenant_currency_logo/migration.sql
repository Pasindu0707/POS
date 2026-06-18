-- AlterTable
ALTER TABLE "admin"."tenants" ADD COLUMN     "currency_code" TEXT NOT NULL DEFAULT 'USD',
ADD COLUMN     "logo" TEXT;
