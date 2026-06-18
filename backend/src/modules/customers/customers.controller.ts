import {
  Body,
  Controller,
  Delete,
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
import { Roles } from '../../common/decorators/roles.decorator';
import { CustomersService } from './customers.service';
import { CreateCustomerDto, RedeemPointsDto, UpdateCustomerDto } from './dto/customer.dto';

@ApiTags('customers')
@ApiBearerAuth()
@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Post()
  @ApiOperation({ summary: 'Register a customer profile' })
  createCustomer(@Body() dto: CreateCustomerDto) {
    return this.customersService.createCustomer(dto);
  }

  @Get()
  @ApiOperation({ summary: 'List/search customers' })
  @ApiQuery({ name: 'search', required: false })
  listCustomers(@Query('search') search?: string) {
    return this.customersService.listCustomers(search);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a customer profile' })
  getCustomer(@Param('id', ParseUUIDPipe) id: string) {
    return this.customersService.getCustomer(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a customer profile' })
  updateCustomer(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCustomerDto) {
    return this.customersService.updateCustomer(id, dto);
  }

  @Delete(':id')
  @Roles(Role.OWNER, Role.MANAGER)
  @Audited('CUSTOMER_DELETE', 'Customer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete a customer (audited)' })
  deleteCustomer(@Param('id', ParseUUIDPipe) id: string) {
    return this.customersService.deleteCustomer(id);
  }

  @Get(':id/history')
  @ApiOperation({ summary: 'Cross-transaction purchase history' })
  purchaseHistory(@Param('id', ParseUUIDPipe) id: string) {
    return this.customersService.purchaseHistory(id);
  }

  @Get(':id/loyalty')
  @ApiOperation({ summary: 'Dynamically computed loyalty points balance' })
  loyaltyBalance(@Param('id', ParseUUIDPipe) id: string) {
    return this.customersService.loyaltyBalance(id);
  }

  @Post(':id/loyalty/redeem')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Redeem loyalty points' })
  redeemPoints(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RedeemPointsDto) {
    return this.customersService.redeemPoints(id, dto);
  }
}
