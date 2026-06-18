import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Payment, PaymentMethod, PaymentStatus, Prisma } from '@prisma/client';
import { TENANT_PRISMA, TenantPrismaClient } from '../../prisma/tenant-prisma.provider';
import { TenantContextService } from '../../common/tenant-context/tenant-context.service';
import { StripeService } from './stripe.service';

@Injectable()
export class PaymentsService {
  constructor(
    @Inject(TENANT_PRISMA) private readonly db: TenantPrismaClient,
    private readonly stripeService: StripeService,
    private readonly tenantContext: TenantContextService,
  ) {}

  createConnectionToken(): Promise<{ secret: string }> {
    return this.stripeService.createConnectionToken();
  }

  /**
   * Creates the Stripe PaymentIntent for a PENDING card payment. Reuses the
   * checkout idempotency key — retried calls return the same intent.
   */
  async createTerminalIntent(transactionId: string): Promise<{
    paymentIntentId: string;
    clientSecret: string | null;
    amount: string;
  }> {
    const payment = await this.requireCardPayment(transactionId);

    if (payment.stripePaymentIntentId) {
      const existing = await this.stripeService.retrievePaymentIntent(payment.stripePaymentIntentId);
      return {
        paymentIntentId: existing.id,
        clientSecret: existing.client_secret,
        amount: payment.amount.toFixed(2),
      };
    }

    const amountMinor = payment.amount.mul(100).toNearest(1).toNumber();
    const intent = await this.stripeService.createTerminalPaymentIntent(
      amountMinor,
      payment.idempotencyKey,
      {
        tenantId: this.tenantContext.requireTenantId(),
        transactionId,
        paymentId: payment.id,
      },
    );

    await this.db.payment.update({
      where: { id: payment.id },
      data: { stripePaymentIntentId: intent.id },
    });

    return {
      paymentIntentId: intent.id,
      clientSecret: intent.client_secret,
      amount: payment.amount.toFixed(2),
    };
  }

  /**
   * Verifies the PaymentIntent status against Stripe and settles the ledger.
   * Only the Stripe reference token is stored — never card data.
   */
  async confirmTerminalPayment(transactionId: string) {
    const payment = await this.requireCardPayment(transactionId);
    if (!payment.stripePaymentIntentId) {
      throw new BadRequestException('No PaymentIntent created for this transaction yet');
    }

    const intent = await this.stripeService.retrievePaymentIntent(payment.stripePaymentIntentId);
    if (intent.status !== 'succeeded') {
      throw new BadRequestException(`PaymentIntent is "${intent.status}", not "succeeded"`);
    }

    return this.db.$transaction(async (tx) => {
      const settled = await tx.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.PAID },
      });
      const transaction = await tx.transaction.update({
        where: { id: transactionId },
        data: { paymentStatus: PaymentStatus.PAID },
        include: { payments: true },
      });
      return { payment: settled, transaction };
    });
  }

  async listPayments(transactionId?: string): Promise<Payment[]> {
    const where: Prisma.PaymentWhereInput = transactionId ? { transactionId } : {};
    return this.db.payment.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  private async requireCardPayment(transactionId: string): Promise<Payment> {
    const payment = await this.db.payment.findFirst({
      where: { transactionId, method: PaymentMethod.CARD_TERMINAL },
    });
    if (!payment) {
      throw new NotFoundException('No card payment found for this transaction');
    }
    if (payment.status === PaymentStatus.PAID) {
      throw new BadRequestException('Payment is already settled');
    }
    return payment;
  }
}
