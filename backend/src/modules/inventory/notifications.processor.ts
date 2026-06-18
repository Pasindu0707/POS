import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { LowStockEvent } from './events/low-stock.event';
import { NOTIFICATIONS_QUEUE } from './low-stock.listener';

/**
 * Consumes notification jobs off Redis. In production this is where e-mail,
 * push or webhook delivery plugs in; the job payload already carries
 * everything needed (tenant, product, stock level).
 */
@Processor(NOTIFICATIONS_QUEUE)
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  async process(job: Job): Promise<void> {
    if (job.name === 'low-stock') {
      const e = job.data as LowStockEvent;
      this.logger.warn(
        `[tenant ${e.tenantId}] LOW STOCK: "${e.name}" (${e.sku}) at ${e.currentStock} (threshold ${e.threshold})`,
      );
    }
  }
}
