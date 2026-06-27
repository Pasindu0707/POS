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

export class AmendItemDto {
  @ApiProperty({ description: 'Line item UUID of the original transaction' })
  @IsUUID()
  lineItemId!: string;

  @ApiProperty({ example: 2, description: 'The NEW quantity for this line (0 removes the line)' })
  @IsInt()
  @Min(0)
  qty!: number;
}

/**
 * Destructive correction of a settled bill (e.g. cashier rang up an extra item).
 * Each entry is the *new* quantity for an existing line item; the service
 * recomputes totals, adjusts stock, and reconciles payments (refund on a
 * decrease, extra cash payment on an increase).
 */
export class AmendTransactionDto {
  @ApiProperty({ example: 'Customer did not order the second coffee' })
  @IsString()
  @MinLength(3)
  reason!: string;

  @ApiProperty({ type: [AmendItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => AmendItemDto)
  items!: AmendItemDto[];
}
