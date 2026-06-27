import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Audited } from '../../common/decorators/audited.decorator';
import { AuthUser, CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CreateEmployeeDto, SwitchBranchDto, UpdateEmployeeDto } from './dto/employee.dto';
import { EmployeesService } from './employees.service';

@ApiTags('employees')
@ApiBearerAuth()
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Post()
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'Create staff account (enforces plan max_users quota)' })
  createEmployee(@Body() dto: CreateEmployeeDto) {
    return this.employeesService.createEmployee(dto);
  }

  @Get()
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'List staff of the current tenant' })
  listEmployees() {
    return this.employeesService.listEmployees();
  }

  @Patch('me/branch')
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'Switch the branch the current manager/owner operates from' })
  switchMyBranch(@CurrentUser() user: AuthUser, @Body() dto: SwitchBranchDto) {
    return this.employeesService.switchMyBranch(user.userId, dto.locationId);
  }

  @Patch(':id')
  @Roles(Role.OWNER)
  @Audited('EMPLOYEE_UPDATE', 'User')
  @ApiOperation({ summary: 'Update role/activation of a staff member (audited)' })
  updateEmployee(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateEmployeeDto) {
    return this.employeesService.updateEmployee(id, dto);
  }

  @Get('me/shift')
  @ApiOperation({ summary: "The authenticated employee's open shift (null if clocked out)" })
  currentShift(@CurrentUser() user: AuthUser) {
    return this.employeesService.currentShift(user.userId);
  }

  @Post('clock-in')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Mechanical clock-in for the authenticated employee' })
  clockIn(@CurrentUser() user: AuthUser) {
    return this.employeesService.clockIn(user.userId);
  }

  @Post('clock-out')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Clock out of the open shift; returns worked minutes' })
  clockOut(@CurrentUser() user: AuthUser) {
    return this.employeesService.clockOut(user.userId);
  }

  @Get('shifts')
  @Roles(Role.OWNER, Role.MANAGER)
  @ApiOperation({ summary: 'Shift history (latest 200)' })
  @ApiQuery({ name: 'employeeId', required: false })
  listShifts(@Query('employeeId') employeeId?: string) {
    return this.employeesService.listShifts(employeeId);
  }
}
