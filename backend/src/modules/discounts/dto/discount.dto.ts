import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { DiscountScope, DiscountType } from '@prisma/client';
import { IsBoolean, IsEnum, IsNumber, IsOptional, IsString, Min, MinLength } from 'class-validator';

export class CreateDiscountDto {
  @ApiProperty({ example: 'Happy Hour 10%' })
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiProperty({ enum: DiscountType })
  @IsEnum(DiscountType)
  type!: DiscountType;

  @ApiProperty({ example: 10, description: 'PERCENT: whole percent (10 = 10%). FIXED: currency amount.' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  value!: number;

  @ApiProperty({ enum: DiscountScope, description: 'PRODUCT discounts attach to products; BILL discounts apply to a whole sale.' })
  @IsEnum(DiscountScope)
  scope!: DiscountScope;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateDiscountDto extends PartialType(CreateDiscountDto) {}
