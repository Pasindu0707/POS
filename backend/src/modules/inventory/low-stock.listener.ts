import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { Queue } from 'bullmq';
import { LOW_STOCK_EVENT, LowStockEvent } from './events/low-stock.event';

export const NOTIFICATIONS_QUEUE = 'notifications';

@Injectable()
export class LowStockListener {
  private readonly logger = new Logger(LowStockListener.name);

  constructor(@InjectQueue(NOTIFICATIONS_QUEUE) private readonly queue: Queue) {}

  @OnEvent(LOW_STOCK_EVENT, { async: true })
  async handle(event: LowStockEvent): Promise<void> {
    try {
      await this.queue.add(
        'low-stock',
        { ...event },
        {
          jobId: `low-stock:${event.tenantId}:${event.productId}:${event.currentStock}`,
          removeOnComplete: 1000,
          removeOnFail: 5000,
        },
      );
    } catch (err) {
      // Notification delivery must never break the sales path.
      this.logger.error(`Failed to enqueue low-stock notification: ${(err as Error).message}`);
    }
  }
}
