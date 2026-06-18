import { Module } from '@nestjs/common';
import { PlanLimitsService } from './plan-limits.service';
import { TenantsController } from './tenants.controller';
import { TenantsService } from './tenants.service';

@Module({
  controllers: [TenantsController],
  providers: [TenantsService, PlanLimitsService],
  exports: [PlanLimitsService],
})
export class TenantsModule {}
