import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { LocationsModule } from '../locations/locations.module';
import { TenantsModule } from '../tenants/tenants.module';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { LowStockListener, NOTIFICATIONS_QUEUE } from './low-stock.listener';
import { NotificationsProcessor } from './notifications.processor';

@Module({
  imports: [BullModule.registerQueue({ name: NOTIFICATIONS_QUEUE }), TenantsModule, LocationsModule],
  controllers: [InventoryController],
  providers: [InventoryService, LowStockListener, NotificationsProcessor],
  exports: [InventoryService],
})
export class InventoryModule {}
