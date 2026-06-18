-- AlterTable: per-plan location quota + premium feature flags (Phase 0 plan tiers).
ALTER TABLE "admin"."subscription_plans"
  ADD COLUMN     "max_locations" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN     "features" JSONB NOT NULL DEFAULT '[]';
