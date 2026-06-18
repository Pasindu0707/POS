import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { CheckoutEngine } from './checkout.engine';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';

@Module({
  imports: [InventoryModule],
  controllers: [SalesController],
  providers: [SalesService, CheckoutEngine],
  exports: [CheckoutEngine, SalesService],
})
export class SalesModule {}
