import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { InventoryReason } from '@prisma/client';
import { IsEnum, IsIn, IsInt, IsOptional, IsString, NotEquals } from 'class-validator';

export class StockAdjustmentDto {
  @ApiProperty({ example: 25, description: 'Positive to add stock, negative to remove' })
  @IsInt()
  @NotEquals(0)
  changeQty!: number;

  @ApiProperty({ enum: [InventoryReason.RESTOCK, InventoryReason.ADJUSTMENT] })
  @IsEnum(InventoryReason)
  @IsIn([InventoryReason.RESTOCK, InventoryReason.ADJUSTMENT])
  reason!: InventoryReason;

  @ApiPropertyOptional({ example: 'Weekly delivery from supplier' })
  @IsOptional()
  @IsString()
  note?: string;
}
