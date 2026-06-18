import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Customer, Prisma, TransactionStatus } from '@prisma/client';
import { TENANT_PRISMA, TenantPrismaClient } from '../../prisma/tenant-prisma.provider';
import { TenantContextService } from '../../common/tenant-context/tenant-context.service';
import { CreateCustomerDto, RedeemPointsDto, UpdateCustomerDto } from './dto/customer.dto';

export interface LoyaltyBalance {
  customerId: string;
  lifetimeSpend: string;
  pointsEarned: number;
  pointsRedeemed: number;
  pointsBalance: number;
}

@Injectable()
export class CustomersService {
  constructor(
    @Inject(TENANT_PRISMA) private readonly db: TenantPrismaClient,
    private readonly config: ConfigService,
    private readonly tenantContext: TenantContextService,
  ) {}

  createCustomer(dto: CreateCustomerDto): Promise<Customer> {
    return this.db.customer.create({
      data: {
        fullName: dto.fullName,
        email: dto.email?.toLowerCase(),
        phone: dto.phone,
      } as Prisma.CustomerUncheckedCreateInput,
    });
  }

  listCustomers(search?: string): Promise<Customer[]> {
    return this.db.customer.findMany({
      where: search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search } },
            ],
          }
        : {},
      orderBy: { fullName: 'asc' },
      take: 100,
    });
  }

  async getCustomer(id: string): Promise<Customer> {
    const customer = await this.db.customer.findUnique({ where: { id } });
    if (!customer) throw new NotFoundException('Customer not found');
    return customer;
  }

  async updateCustomer(id: string, dto: UpdateCustomerDto): Promise<Customer> {
    await this.getCustomer(id);
    return this.db.customer.update({
      where: { id },
      data: { ...dto, email: dto.email?.toLowerCase() },
    });
  }

  async deleteCustomer(id: string): Promise<Customer> {
    const before = await this.getCustomer(id);
    this.tenantContext.setAuditSnapshot({ entityId: id, before, after: null });
    return this.db.customer.delete({ where: { id } });
  }

  /** Cross-transaction purchase history for the customer profile screen. */
  async purchaseHistory(id: string) {
    await this.getCustomer(id);
    return this.db.transaction.findMany({
      where: { customerId: id },
      include: { lineItems: true, payments: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  /**
   * Loyalty points are derived dynamically — earned from completed spend at
   * LOYALTY_POINTS_PER_CURRENCY_UNIT, minus persisted redemptions.
   */
  async loyaltyBalance(id: string): Promise<LoyaltyBalance> {
    await this.getCustomer(id);

    const [spendAgg, redeemedAgg] = await Promise.all([
      this.db.transaction.aggregate({
        where: {
          customerId: id,
          status: { in: [TransactionStatus.COMPLETED, TransactionStatus.PARTIALLY_REFUNDED] },
        },
        _sum: { total: true },
      }),
      this.db.loyaltyRedemption.aggregate({
        where: { customerId: id },
        _sum: { points: true },
      }),
    ]);

    const rate = Number(this.config.get('LOYALTY_POINTS_PER_CURRENCY_UNIT', '1'));
    const lifetimeSpend = spendAgg._sum.total ?? new Prisma.Decimal(0);
    const pointsEarned = lifetimeSpend.mul(rate).floor().toNumber();
    const pointsRedeemed = redeemedAgg._sum.points ?? 0;

    return {
      customerId: id,
      lifetimeSpend: lifetimeSpend.toFixed(2),
      pointsEarned,
      pointsRedeemed,
      pointsBalance: pointsEarned - pointsRedeemed,
    };
  }

  async redeemPoints(id: string, dto: RedeemPointsDto) {
    const balance = await this.loyaltyBalance(id);
    if (dto.points > balance.pointsBalance) {
      throw new BadRequestException(
        `Insufficient loyalty balance: has ${balance.pointsBalance}, requested ${dto.points}`,
      );
    }
    const redemption = await this.db.loyaltyRedemption.create({
      data: {
        customerId: id,
        points: dto.points,
        note: dto.note,
      } as Prisma.LoyaltyRedemptionUncheckedCreateInput,
    });
    return { redemption, balance: await this.loyaltyBalance(id) };
  }
}
