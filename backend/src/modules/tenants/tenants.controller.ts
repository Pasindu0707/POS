import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { SkipTenant } from '../../common/decorators/skip-tenant.decorator';
import { AdminApiKeyGuard } from '../../common/guards/admin-api-key.guard';
import { CreatePlanDto } from './dto/create-plan.dto';
import { OnboardTenantDto } from './dto/onboard-tenant.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { OnboardingResult, TenantsService } from './tenants.service';

@ApiTags('tenants (platform admin)')
@Controller('tenants')
@Public()
@SkipTenant()
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  // ---- Tenant onboarding (platform admin only) ----

  @Post('onboard')
  @UseGuards(AdminApiKeyGuard)
  @ApiHeader({ name: 'x-admin-api-key', required: true })
  @ApiOperation({ summary: 'Register a shop: atomically create tenant + owner account' })
  onboard(@Body() dto: OnboardTenantDto): Promise<OnboardingResult> {
    return this.tenantsService.onboard(dto);
  }

  @Get('plans/public')
  @ApiOperation({ summary: 'List subscription plans (used by the admin onboarding form)' })
  listPlansPublic() {
    return this.tenantsService.listPlans();
  }

  // ---- Platform back-office (x-admin-api-key) ----

  @Post('plans')
  @UseGuards(AdminApiKeyGuard)
  @ApiHeader({ name: 'x-admin-api-key', required: true })
  @ApiOperation({ summary: 'Create a subscription plan' })
  createPlan(@Body() dto: CreatePlanDto) {
    return this.tenantsService.createPlan(dto);
  }

  @Patch('plans/:id')
  @UseGuards(AdminApiKeyGuard)
  @ApiHeader({ name: 'x-admin-api-key', required: true })
  @ApiOperation({ summary: 'Update a subscription plan' })
  updatePlan(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdatePlanDto) {
    return this.tenantsService.updatePlan(id, dto);
  }

  @Delete('plans/:id')
  @UseGuards(AdminApiKeyGuard)
  @ApiHeader({ name: 'x-admin-api-key', required: true })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete an unused subscription plan' })
  deletePlan(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantsService.deletePlan(id);
  }

  @Get()
  @UseGuards(AdminApiKeyGuard)
  @ApiHeader({ name: 'x-admin-api-key', required: true })
  @ApiOperation({ summary: 'List all tenants in the registry' })
  listTenants() {
    return this.tenantsService.listTenants();
  }

  @Get(':id')
  @UseGuards(AdminApiKeyGuard)
  @ApiHeader({ name: 'x-admin-api-key', required: true })
  @ApiOperation({ summary: 'Fetch a tenant by id' })
  getTenant(@Param('id', ParseUUIDPipe) id: string) {
    return this.tenantsService.getTenant(id);
  }

  @Patch(':id')
  @UseGuards(AdminApiKeyGuard)
  @ApiHeader({ name: 'x-admin-api-key', required: true })
  @ApiOperation({ summary: 'Update tenant (rename, suspend/activate, change plan)' })
  updateTenant(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTenantDto) {
    return this.tenantsService.updateTenant(id, dto);
  }
}
