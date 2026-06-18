import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsString,
  IsUUID,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class RefundItemDto {
  @ApiProperty({ description: 'Line item UUID of the original transaction' })
  @IsUUID()
  lineItemId!: string;

  @ApiProperty({ example: 1, description: 'Quantity to refund (restocked)' })
  @IsInt()
  @Min(1)
  qty!: number;
}

export class RefundDto {
  @ApiProperty({ example: 'Customer returned damaged goods' })
  @IsString()
  @MinLength(3)
  reason!: string;

  @ApiProperty({ type: [RefundItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => RefundItemDto)
  items!: RefundItemDto[];
}

export class VoidDto {
  @ApiProperty({ example: 'Cashier keyed the wrong items' })
  @IsString()
  @MinLength(3)
  reason!: string;
}
