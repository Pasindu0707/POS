import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { LocationType } from '@prisma/client';
import { IsBoolean, IsEnum, IsOptional, IsString, MinLength } from 'class-validator';

export class CreateLocationDto {
  @ApiProperty({ example: 'Downtown Branch' })
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiProperty({ enum: LocationType, description: 'BRANCH sells; WAREHOUSE only holds/feeds stock' })
  @IsEnum(LocationType)
  type!: LocationType;

  @ApiPropertyOptional({ example: '12 High Street' })
  @IsOptional()
  @IsString()
  address?: string;
}

export class UpdateLocationDto extends PartialType(CreateLocationDto) {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
