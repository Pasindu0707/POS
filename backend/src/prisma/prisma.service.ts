import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

/**
 * ADMIN CONTEXT client.
 *
 * Use this client ONLY for:
 *  - "admin" schema models (Tenant, SubscriptionPlan)
 *  - controlled cross-tenant platform operations (e.g. onboarding, where the
 *    tenant row is created in the same transaction as its owner user)
 *
 * All day-to-day store operations must go through TENANT_PRISMA instead,
 * which enforces tenant_id scoping automatically.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('Connected to PostgreSQL');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
