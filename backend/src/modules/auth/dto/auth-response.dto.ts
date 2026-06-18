import { ApiProperty } from '@nestjs/swagger';
import { LocationType, Role } from '@prisma/client';

export class AuthUserDto {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty({ enum: Role }) role!: Role;
  @ApiProperty() tenantId!: string;
}

export class TenantBrandingDto {
  @ApiProperty() id!: string;
  @ApiProperty() shopName!: string;
  @ApiProperty({ example: 'USD' }) currencyCode!: string;
  @ApiProperty({ nullable: true, description: 'Logo data URL, or null' })
  logo!: string | null;
}

export class BranchDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: LocationType }) type!: LocationType;
}

export class AuthConfigDto {
  @ApiProperty({ example: 100, description: 'Loyalty points required to redeem 1 unit of currency' })
  loyaltyRedeemPointsPerCurrency!: number;
}

export class PlanSummaryDto {
  @ApiProperty({ example: 'Growth' }) planName!: string;
  @ApiProperty({ type: [String], example: ['multi-branch', 'gift-cards'], description: 'Enabled premium feature keys' })
  features!: string[];
  @ApiProperty({ example: 25 }) maxUsers!: number;
  @ApiProperty({ example: 10000 }) maxProducts!: number;
  @ApiProperty({ example: 10 }) maxLocations!: number;
}

export class AuthResponseDto {
  @ApiProperty() accessToken!: string;
  @ApiProperty() refreshToken!: string;
  @ApiProperty({ type: AuthUserDto }) user!: AuthUserDto;
  @ApiProperty({ type: TenantBrandingDto }) tenant!: TenantBrandingDto;
  @ApiProperty({ type: BranchDto, nullable: true }) branch!: BranchDto | null;
  @ApiProperty({ type: AuthConfigDto }) config!: AuthConfigDto;
  @ApiProperty({ type: PlanSummaryDto }) plan!: PlanSummaryDto;
}
