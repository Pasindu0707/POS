import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ConfirmTerminalPaymentDto, CreateTerminalIntentDto } from './dto/payment.dto';
import { PaymentsService } from './payments.service';

@ApiTags('payments')
@ApiBearerAuth()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('terminal/connection-token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Issue a Stripe Terminal connection token for the POS device' })
  createConnectionToken() {
    return this.paymentsService.createConnectionToken();
  }

  @Post('terminal/intent')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Create/replay the PaymentIntent for a pending card transaction (idempotent)',
  })
  createTerminalIntent(@Body() dto: CreateTerminalIntentDto) {
    return this.paymentsService.createTerminalIntent(dto.transactionId);
  }

  @Post('terminal/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify the PaymentIntent succeeded and settle the ledger' })
  confirmTerminalPayment(@Body() dto: ConfirmTerminalPaymentDto) {
    return this.paymentsService.confirmTerminalPayment(dto.transactionId);
  }

  @Get()
  @ApiOperation({ summary: 'List payments (optionally filtered by transaction)' })
  @ApiQuery({ name: 'transactionId', required: false })
  listPayments(@Query('transactionId') transactionId?: string) {
    return this.paymentsService.listPayments(transactionId);
  }
}
