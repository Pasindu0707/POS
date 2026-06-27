import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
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
import { CheckoutDto } from './dto/checkout.dto';
import { RefundDto, VoidDto } from './dto/refund.dto';
import { UpdateTransactionDto } from './dto/update-transaction.dto';
import { AmendTransactionDto } from './dto/amend-transaction.dto';
import { SalesService } from './sales.service';

@ApiTags('sales')
@ApiBearerAuth()
@Controller('sales')
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Post('checkout')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Atomic checkout: lock stock → snapshot prices → deduct stock + logs → create transaction. Rolls back entirely on any failure.',
  })
  checkout(@Body() dto: CheckoutDto, @CurrentUser() user: AuthUser) {
    return this.salesService.checkout(dto, user);
  }

  @Get('transactions')
  @ApiOperation({ summary: 'List recent transactions' })
  @ApiQuery({ name: 'take', required: false, type: Number })
  listTransactions(@Query('take', new ParseIntPipe({ optional: true })) take?: number) {
    return this.salesService.listTransactions(take ?? 50);
  }

  @Get('transactions/:id')
  @ApiOperation({ summary: 'Get a transaction with line items, payments and refunds' })
  getTransaction(@Param('id', ParseUUIDPipe) id: string) {
    return this.salesService.getTransaction(id);
  }

  @Patch('transactions/:id')
  @Roles(Role.OWNER, Role.MANAGER)
  @Audited('SALE_EDIT', 'Transaction')
  @ApiOperation({ summary: 'Edit a sale (re-attach / detach customer only — append-only ledger)' })
  updateTransaction(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTransactionDto) {
    return this.salesService.updateTransaction(id, dto.customerId ?? null);
  }

  @Post('transactions/:id/void')
  @Roles(Role.OWNER, Role.MANAGER)
  @Audited('SALE_VOID', 'Transaction')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Void a completed sale (append-only, restocks, audited)' })
  voidTransaction(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VoidDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.salesService.voidTransaction(id, dto, user);
  }

  @Post('transactions/:id/refund')
  @Roles(Role.OWNER, Role.MANAGER)
  @Audited('SALE_REFUND', 'Transaction')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Partial/full refund from immutable snapshots (append-only, audited)' })
  refundTransaction(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RefundDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.salesService.refundTransaction(id, dto, user);
  }

  @Patch('transactions/:id/amend')
  @Roles(Role.OWNER, Role.MANAGER)
  @Audited('SALE_AMEND', 'Transaction')
  @ApiOperation({
    summary:
      'Destructively correct a settled bill (new line quantities): recomputes totals + stock and reconciles payments (refund/extra charge)',
  })
  amendTransaction(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AmendTransactionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.salesService.amendTransaction(id, dto, user);
  }
}
