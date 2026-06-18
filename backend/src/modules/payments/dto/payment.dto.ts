import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class CreateTerminalIntentDto {
  @ApiProperty({ description: 'Transaction UUID returned by /sales/checkout' })
  @IsUUID()
  transactionId!: string;
}

export class ConfirmTerminalPaymentDto {
  @ApiProperty({ description: 'Transaction UUID whose card payment should be settled' })
  @IsUUID()
  transactionId!: string;
}
