import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MinLength,
} from 'class-validator';

export class CreateEmployeeDto {
  @ApiProperty({ example: 'cashier@demo-shop.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'John Cashier' })
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiProperty({ example: 'Sup3rSecret!' })
  @IsString()
  @MinLength(8)
  password!: string;

  @ApiProperty({ enum: [Role.MANAGER, Role.CASHIER], description: 'OWNER is created via onboarding only' })
  @IsEnum(Role)
  @IsIn([Role.MANAGER, Role.CASHIER])
  role!: Role;

  @ApiPropertyOptional({ description: 'Branch (location) the employee operates from' })
  @IsOptional()
  @IsUUID()
  locationId?: string;
}

export class UpdateEmployeeDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(2)
  fullName?: string;

  @ApiPropertyOptional({ enum: [Role.MANAGER, Role.CASHIER] })
  @IsOptional()
  @IsEnum(Role)
  @IsIn([Role.MANAGER, Role.CASHIER])
  role?: Role;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ description: 'Reassign the employee to a branch' })
  @IsOptional()
  @IsUUID()
  locationId?: string;
}

export class SwitchBranchDto {
  @ApiProperty({ description: 'Branch (location) to operate from' })
  @IsUUID()
  locationId!: string;
}
