import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

export class AddStockDto {
  @ApiProperty({ description: 'Product UUID' })
  @IsUUID()
  productId!: string;

  @ApiProperty({ example: 50, description: 'Positive to receive, negative to correct down' })
  @IsInt()
  changeQty!: number;

  @ApiPropertyOptional({ example: 'Supplier delivery #1042' })
  @IsOptional()
  @IsString()
  note?: string;
}

export class TransferItemDto {
  @ApiProperty({ description: 'Product UUID' })
  @IsUUID()
  productId!: string;

  @ApiProperty({ example: 10 })
  @IsInt()
  @Min(1)
  qty!: number;
}

export class CreateTransferDto {
  @ApiProperty({ description: 'Source location UUID (warehouse or branch)' })
  @IsUUID()
  fromLocationId!: string;

  @ApiProperty({ description: 'Destination location UUID' })
  @IsUUID()
  toLocationId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  note?: string;

  @ApiProperty({ type: [TransferItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => TransferItemDto)
  items!: TransferItemDto[];
}
