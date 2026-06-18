import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, IsUUID, Min } from 'class-validator';

export class IssueGiftCardDto {
  @ApiPropertyOptional({ description: 'Card code; auto-generated if omitted' })
  @IsOptional()
  @IsString()
  code?: string;

  @ApiProperty({ example: 50, description: 'Initial balance loaded onto the card' })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;

  @ApiPropertyOptional({ description: 'Customer this card was sold to' })
  @IsOptional()
  @IsUUID()
  customerId?: string;
}

export class TopUpGiftCardDto {
  @ApiProperty({ example: 25 })
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;
}
