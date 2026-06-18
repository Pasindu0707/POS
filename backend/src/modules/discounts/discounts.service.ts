import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Discount, Prisma } from '@prisma/client';
import { TENANT_PRISMA, TenantPrismaClient } from '../../prisma/tenant-prisma.provider';
import { CreateDiscountDto, UpdateDiscountDto } from './dto/discount.dto';

@Injectable()
export class DiscountsService {
  constructor(@Inject(TENANT_PRISMA) private readonly db: TenantPrismaClient) {}

  create(dto: CreateDiscountDto): Promise<Discount> {
    return this.db.discount.create({
      data: {
        name: dto.name,
        type: dto.type,
        value: new Prisma.Decimal(dto.value),
        scope: dto.scope,
        isActive: dto.isActive ?? true,
      } as Prisma.DiscountUncheckedCreateInput,
    });
  }

  list(): Promise<Discount[]> {
    return this.db.discount.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async get(id: string): Promise<Discount> {
    const discount = await this.db.discount.findFirstOrThrow({ where: { id } }).catch(() => {
      throw new NotFoundException('Discount not found');
    });
    return discount;
  }

  async update(id: string, dto: UpdateDiscountDto): Promise<Discount> {
    await this.get(id);
    return this.db.discount.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.type !== undefined && { type: dto.type }),
        ...(dto.value !== undefined && { value: new Prisma.Decimal(dto.value) }),
        ...(dto.scope !== undefined && { scope: dto.scope }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });
  }

  async remove(id: string): Promise<Discount> {
    await this.get(id);
    // Products referencing this discount are unassigned automatically (FK onDelete: SetNull).
    return this.db.discount.delete({ where: { id } });
  }
}
