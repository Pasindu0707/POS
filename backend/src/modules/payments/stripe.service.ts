import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

/**
 * Thin wrapper around the Stripe SDK (test mode). PCI scope is kept minimal:
 * raw PANs never reach this backend — Stripe Terminal hardware tokenizes the
 * card and we persist only PaymentIntent reference ids.
 */
@Injectable()
export class StripeService {
  private readonly logger = new Logger(StripeService.name);
  private client: Stripe | null = null;

  constructor(private readonly config: ConfigService) {}

  get currency(): string {
    return this.config.get<string>('DEFAULT_CURRENCY', 'usd');
  }

  private get stripe(): Stripe {
    if (!this.client) {
      const key = this.config.get<string>('STRIPE_SECRET_KEY');
      if (!key) {
        throw new BadRequestException(
          'Stripe is not configured (STRIPE_SECRET_KEY missing). Card payments unavailable.',
        );
      }
      this.client = new Stripe(key, { apiVersion: '2023-10-16' });
    }
    return this.client;
  }

  /** Connection token consumed by the Stripe Terminal SDK on the POS device. */
  async createConnectionToken(): Promise<{ secret: string }> {
    const token = await this.stripe.terminal.connectionTokens.create();
    return { secret: token.secret };
  }

  /**
   * Creates (or idempotently replays) a PaymentIntent for a card-present
   * charge. The idempotency key comes from the checkout payload, so network
   * retries can never double-charge.
   */
  async createTerminalPaymentIntent(
    amountMinorUnits: number,
    idempotencyKey: string,
    metadata: Record<string, string>,
  ): Promise<Stripe.PaymentIntent> {
    return this.stripe.paymentIntents.create(
      {
        amount: amountMinorUnits,
        currency: this.currency,
        payment_method_types: ['card_present'],
        capture_method: 'automatic',
        metadata,
      },
      { idempotencyKey: `pi:${idempotencyKey}` },
    );
  }

  retrievePaymentIntent(paymentIntentId: string): Promise<Stripe.PaymentIntent> {
    return this.stripe.paymentIntents.retrieve(paymentIntentId);
  }

  async cancelPaymentIntent(paymentIntentId: string): Promise<void> {
    try {
      await this.stripe.paymentIntents.cancel(paymentIntentId);
    } catch (err) {
      this.logger.warn(`Could not cancel PaymentIntent ${paymentIntentId}: ${(err as Error).message}`);
    }
  }
}
