import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { IsEmail, IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';

export class CreateCustomerDto {
  @ApiProperty({ example: 'Alice Buyer' })
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiPropertyOptional({ example: 'alice@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '+15551234567' })
  @IsOptional()
  @IsString()
  phone?: string;
}

export class UpdateCustomerDto extends PartialType(CreateCustomerDto) {}

export class RedeemPointsDto {
  @ApiProperty({ example: 100 })
  @IsInt()
  @Min(1)
  points!: number;

  @ApiPropertyOptional({ example: 'Redeemed for free coffee' })
  @IsOptional()
  @IsString()
  note?: string;
}
