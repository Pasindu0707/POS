import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { GiftCard, GiftCardTxnType, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { TENANT_PRISMA, TenantPrismaClient } from '../../prisma/tenant-prisma.provider';
import { IssueGiftCardDto, TopUpGiftCardDto } from './dto/gift-card.dto';

@Injectable()
export class GiftCardsService {
  constructor(@Inject(TENANT_PRISMA) private readonly db: TenantPrismaClient) {}

  list(): Promise<GiftCard[]> {
    return this.db.giftCard.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async issue(dto: IssueGiftCardDto): Promise<GiftCard> {
    const code = dto.code?.trim() || this.generateCode();
    const existing = await this.db.giftCard.findFirst({ where: { code } });
    if (existing) throw new ConflictException(`Gift card code "${code}" already exists`);

    const amount = new Prisma.Decimal(dto.amount);
    return this.db.$transaction(async (tx) => {
      const card = await tx.giftCard.create({
        data: {
          code,
          initialBalance: amount,
          balance: amount,
          customerId: dto.customerId ?? null,
        } as Prisma.GiftCardUncheckedCreateInput,
      });
      await tx.giftCardTxn.create({
        data: {
          giftCardId: card.id,
          type: GiftCardTxnType.ISSUE,
          amount,
          note: 'Issued / sold',
        } as Prisma.GiftCardTxnUncheckedCreateInput,
      });
      return card;
    });
  }

  /** Public-ish lookup so a cashier can check a card's balance before applying it. */
  async lookup(code: string): Promise<GiftCard> {
    const card = await this.db.giftCard.findFirst({ where: { code } });
    if (!card) throw new NotFoundException('Gift card not found');
    return card;
  }

  async topUp(id: string, dto: TopUpGiftCardDto): Promise<GiftCard> {
    await this.requireCard(id);
    const amount = new Prisma.Decimal(dto.amount);
    return this.db.$transaction(async (tx) => {
      await tx.giftCardTxn.create({
        data: {
          giftCardId: id,
          type: GiftCardTxnType.TOPUP,
          amount,
          note: 'Top-up',
        } as Prisma.GiftCardTxnUncheckedCreateInput,
      });
      return tx.giftCard.update({ where: { id }, data: { balance: { increment: amount } } });
    });
  }

  async setActive(id: string, isActive: boolean): Promise<GiftCard> {
    await this.requireCard(id);
    return this.db.giftCard.update({ where: { id }, data: { isActive } });
  }

  listTransactions(giftCardId: string) {
    return this.db.giftCardTxn.findMany({ where: { giftCardId }, orderBy: { createdAt: 'desc' } });
  }

  private async requireCard(id: string): Promise<GiftCard> {
    const card = await this.db.giftCard.findFirst({ where: { id } });
    if (!card) throw new NotFoundException('Gift card not found');
    return card;
  }

  private generateCode(): string {
    return `GC-${randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase()}`;
  }
}
