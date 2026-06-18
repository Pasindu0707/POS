import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CheckoutItemDto {
  @ApiProperty({ description: 'Product UUID' })
  @IsUUID()
  productId!: string;

  @ApiProperty({ example: 2 })
  @IsInt()
  @Min(1)
  qty!: number;

  @ApiPropertyOptional({ example: 0.5, description: 'Absolute discount applied to this line' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  discount?: number;
}

export class CheckoutPaymentDto {
  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @ApiPropertyOptional({
    example: 7.5,
    description: 'Portion of the bill paid by this tender. Omit on a single tender to take the full total.',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amount?: number;

  @ApiPropertyOptional({ example: 20, description: 'Cash tendered (CASH only)' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  cashReceived?: number;

  @ApiPropertyOptional({ description: 'Gift card code (GIFT_CARD only)' })
  @IsOptional()
  @IsString()
  giftCardCode?: string;
}

export class CheckoutDto {
  @ApiPropertyOptional({
    description: 'Client-generated transaction UUID (offline-first); server generates one if omitted',
  })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ type: [CheckoutItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CheckoutItemDto)
  items!: CheckoutItemDto[];

  @ApiPropertyOptional({ description: 'Customer UUID for CRM/loyalty attribution' })
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiProperty({ description: 'Unique key per checkout attempt; retries must reuse it' })
  @IsString()
  @MinLength(8)
  idempotencyKey!: string;

  @ApiProperty({ type: [CheckoutPaymentDto], description: 'One or more tenders (split tender)' })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CheckoutPaymentDto)
  payments!: CheckoutPaymentDto[];
}
