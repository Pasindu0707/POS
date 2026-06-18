-- CreateEnum
CREATE TYPE "public"."GiftCardTxnType" AS ENUM ('ISSUE', 'REDEEM', 'REFUND', 'TOPUP');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "public"."PaymentMethod" ADD VALUE 'VISA';
ALTER TYPE "public"."PaymentMethod" ADD VALUE 'MASTERCARD';
ALTER TYPE "public"."PaymentMethod" ADD VALUE 'BANK_TRANSFER';
ALTER TYPE "public"."PaymentMethod" ADD VALUE 'GIFT_CARD';
ALTER TYPE "public"."PaymentMethod" ADD VALUE 'LOYALTY';

-- AlterTable
ALTER TABLE "public"."loyalty_redemptions" ADD COLUMN     "transaction_id" UUID;

-- AlterTable
ALTER TABLE "public"."payments" ADD COLUMN     "gift_card_id" UUID;

-- CreateTable
CREATE TABLE "public"."gift_cards" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "initial_balance" DECIMAL(12,2) NOT NULL,
    "balance" DECIMAL(12,2) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "customer_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gift_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."gift_card_txns" (
    "id" UUID NOT NULL,
    "tenant_id" UUID NOT NULL,
    "gift_card_id" UUID NOT NULL,
    "type" "public"."GiftCardTxnType" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "transaction_id" UUID,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gift_card_txns_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "gift_cards_tenant_id_idx" ON "public"."gift_cards"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "gift_cards_tenant_id_code_key" ON "public"."gift_cards"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "gift_card_txns_tenant_id_gift_card_id_idx" ON "public"."gift_card_txns"("tenant_id", "gift_card_id");

-- AddForeignKey
ALTER TABLE "public"."payments" ADD CONSTRAINT "payments_gift_card_id_fkey" FOREIGN KEY ("gift_card_id") REFERENCES "public"."gift_cards"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."gift_card_txns" ADD CONSTRAINT "gift_card_txns_gift_card_id_fkey" FOREIGN KEY ("gift_card_id") REFERENCES "public"."gift_cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;
