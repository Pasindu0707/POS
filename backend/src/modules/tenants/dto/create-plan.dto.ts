import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { FEATURE_KEYS, FeatureKey } from '../../../common/features/feature-keys';

export class CreatePlanDto {
  @ApiProperty({ example: 'Growth' })
  @IsString()
  @MinLength(2)
  planName!: string;

  @ApiProperty({ example: 25 })
  @IsInt()
  @Min(1)
  maxUsers!: number;

  @ApiProperty({ example: 10000 })
  @IsInt()
  @Min(1)
  maxProducts!: number;

  @ApiProperty({ example: 10, description: 'Max branches + warehouses', default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  maxLocations?: number;

  @ApiProperty({
    type: [String],
    enum: FEATURE_KEYS,
    example: ['multi-branch', 'gift-cards'],
    description: 'Enabled premium feature keys',
    default: [],
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(FEATURE_KEYS as readonly string[], { each: true })
  features?: FeatureKey[];

  @ApiProperty({ example: 79.99 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  monthlyPrice!: number;
}
