import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MinLength,
} from 'class-validator';

export class OnboardTenantDto {
  @ApiProperty({ example: 'Demo Coffee Shop' })
  @IsString()
  @MinLength(2)
  shopName!: string;

  @ApiPropertyOptional({ example: 'USD', description: 'ISO-4217 currency code (defaults to USD)' })
  @IsOptional()
  @IsString()
  @Length(3, 3)
  currencyCode?: string;

  @ApiPropertyOptional({
    description: 'Shop logo as a data URL (data:image/png;base64,...)',
  })
  @IsOptional()
  @IsString()
  logo?: string;

  @ApiProperty({ example: 'demo-coffee', description: 'Unique subdomain slug' })
  @Matches(/^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])?$/, {
    message: 'subdomain must be a lowercase DNS-safe slug',
  })
  subdomain!: string;

  @ApiProperty({ description: 'Subscription plan UUID' })
  @IsUUID()
  planId!: string;

  @ApiProperty({ example: 'Jane Owner' })
  @IsString()
  @MinLength(2)
  ownerFullName!: string;

  @ApiProperty({ example: 'owner@demo-shop.com' })
  @IsEmail()
  ownerEmail!: string;

  @ApiProperty({ example: 'Sup3rSecret!' })
  @IsString()
  @MinLength(8)
  ownerPassword!: string;
}
