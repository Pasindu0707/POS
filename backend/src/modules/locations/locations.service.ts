import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InventoryReason, Location, Prisma } from '@prisma/client';
import { TENANT_PRISMA, TenantPrismaClient } from '../../prisma/tenant-prisma.provider';
import { TenantContextService } from '../../common/tenant-context/tenant-context.service';
import { PlanLimitsService } from '../tenants/plan-limits.service';
import { CreateLocationDto, UpdateLocationDto } from './dto/location.dto';
import { AddStockDto, CreateTransferDto } from './dto/stock.dto';

@Injectable()
export class LocationsService {
  constructor(
    @Inject(TENANT_PRISMA) private readonly db: TenantPrismaClient,
    private readonly tenantContext: TenantContextService,
    private readonly planLimits: PlanLimitsService,
  ) {}

  // ---------- Locations (branches & warehouses) ----------

  listLocations(): Promise<Location[]> {
    return this.db.location.findMany({ orderBy: [{ type: 'asc' }, { name: 'asc' }] });
  }

  async createLocation(dto: CreateLocationDto): Promise<Location> {
    await this.planLimits.assertCanAddLocation();
    return this.db.location.create({
      data: { name: dto.name, type: dto.type, address: dto.address } as Prisma.LocationUncheckedCreateInput,
    });
  }

  async updateLocation(id: string, dto: UpdateLocationDto): Promise<Location> {
    await this.requireLocation(id);
    return this.db.location.update({ where: { id }, data: dto });
  }

  async deleteLocation(id: string): Promise<Location> {
    await this.requireLocation(id);
    const [stockRows, userCount] = await Promise.all([
      this.db.branchStock.count({ where: { locationId: id, qty: { not: 0 } } }),
      this.db.user.count({ where: { locationId: id } }),
    ]);
    if (stockRows > 0) throw new ConflictException('Location still holds stock — transfer it out first');
    if (userCount > 0) throw new ConflictException('Location has staff assigned — reassign them first');
    // Remove any zero-qty stock rows, then the location.
    await this.db.branchStock.deleteMany({ where: { locationId: id } });
    return this.db.location.delete({ where: { id } });
  }

  /** The location the acting user operates from (their branch). */
  async actingLocationId(): Promise<string | null> {
    const userId = this.tenantContext.userId;
    if (!userId) return null;
    const user = await this.db.user.findFirst({ where: { id: userId }, select: { locationId: true } });
    return user?.locationId ?? null;
  }

  // ---------- Per-location stock ----------

  /** Every active product with its quantity at the given location (0 when none). */
  async getLocationStock(locationId: string) {
    await this.requireLocation(locationId);
    const [products, stock] = await Promise.all([
      this.db.product.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } }),
      this.db.branchStock.findMany({ where: { locationId } }),
    ]);
    const qtyByProduct = new Map(stock.map((s) => [s.productId, s.qty]));
    return products.map((p) => ({
      productId: p.id,
      sku: p.sku,
      name: p.name,
      price: p.price,
      lowStockThreshold: p.lowStockThreshold,
      qty: qtyByProduct.get(p.id) ?? 0,
    }));
  }

  /** Receive / correct stock at a single location (e.g. goods arriving at a warehouse). */
  async addStock(locationId: string, dto: AddStockDto) {
    await this.requireLocation(locationId);
    await this.requireProduct(dto.productId);
    const tenantId = this.tenantContext.requireTenantId();

    return this.db.$transaction(async (tx) => {
      // Lock the product row so concurrent stock writes (sales/transfers) can't race.
      await tx.$queryRaw`
        SELECT id FROM public.products
        WHERE tenant_id = ${tenantId}::uuid AND id = ${dto.productId}::uuid
        FOR UPDATE`;
      const existing = await tx.branchStock.findFirst({
        where: { locationId, productId: dto.productId },
      });
      const resulting = (existing?.qty ?? 0) + dto.changeQty;
      if (resulting < 0) {
        throw new BadRequestException(
          `Adjustment would drive stock negative (have ${existing?.qty ?? 0}, change ${dto.changeQty})`,
        );
      }
      await this.bumpStock(tx, locationId, dto.productId, dto.changeQty, existing?.id);
      await tx.product.update({
        where: { id: dto.productId },
        data: { stockQty: { increment: dto.changeQty } },
      });
      await tx.inventoryLog.create({
        data: {
          productId: dto.productId,
          changeQty: dto.changeQty,
          reason: dto.changeQty >= 0 ? InventoryReason.RESTOCK : InventoryReason.ADJUSTMENT,
          employeeId: this.tenantContext.userId,
          locationId,
          note: dto.note ?? null,
        } as Prisma.InventoryLogUncheckedCreateInput,
      });
      return { locationId, productId: dto.productId, qty: resulting };
    });
  }

  // ---------- Stock transfers ----------

  async createTransfer(dto: CreateTransferDto) {
    if (dto.fromLocationId === dto.toLocationId) {
      throw new BadRequestException('Source and destination must be different locations');
    }
    await this.requireLocation(dto.fromLocationId);
    await this.requireLocation(dto.toLocationId);

    // Nested creates are not stamped by the tenant extension — set it explicitly.
    const tenantId = this.tenantContext.requireTenantId();

    return this.db.$transaction(async (tx) => {
      // Lock all involved product rows up front so concurrent transfers/sales
      // can't both pass the sufficiency check and over-draw the source.
      const productIds = [...new Set(dto.items.map((i) => i.productId))];
      await tx.$queryRaw`
        SELECT id FROM public.products
        WHERE tenant_id = ${tenantId}::uuid AND id = ANY(${productIds}::uuid[])
        FOR UPDATE`;

      const bump = async (locationId: string, productId: string, delta: number): Promise<void> => {
        const existing = await tx.branchStock.findFirst({ where: { locationId, productId } });
        await this.bumpStock(tx, locationId, productId, delta, existing?.id);
      };

      // Validate sufficient stock at the source under the transaction.
      for (const item of dto.items) {
        const fromRow = await tx.branchStock.findFirst({
          where: { locationId: dto.fromLocationId, productId: item.productId },
        });
        const have = fromRow?.qty ?? 0;
        if (have < item.qty) {
          const product = await tx.product.findFirst({ where: { id: item.productId } });
          throw new ConflictException(
            `Insufficient stock at source for "${product?.name ?? item.productId}": have ${have}, need ${item.qty}`,
          );
        }
      }

      for (const item of dto.items) {
        await bump(dto.fromLocationId, item.productId, -item.qty);
        await bump(dto.toLocationId, item.productId, item.qty);
        await tx.inventoryLog.createMany({
          data: [
            {
              productId: item.productId,
              changeQty: -item.qty,
              reason: InventoryReason.ADJUSTMENT,
              employeeId: this.tenantContext.userId,
              locationId: dto.fromLocationId,
              note: 'Stock transfer out',
            },
            {
              productId: item.productId,
              changeQty: item.qty,
              reason: InventoryReason.ADJUSTMENT,
              employeeId: this.tenantContext.userId,
              locationId: dto.toLocationId,
              note: 'Stock transfer in',
            },
          ] as Prisma.InventoryLogUncheckedCreateInput[],
        });
      }

      return tx.stockTransfer.create({
        data: {
          fromLocationId: dto.fromLocationId,
          toLocationId: dto.toLocationId,
          employeeId: this.tenantContext.userId ?? null,
          note: dto.note ?? null,
          items: { create: dto.items.map((i) => ({ tenantId, productId: i.productId, qty: i.qty })) },
        } as Prisma.StockTransferUncheckedCreateInput,
        include: {
          items: { include: { product: { select: { sku: true, name: true } } } },
          fromLocation: { select: { name: true } },
          toLocation: { select: { name: true } },
        },
      });
    });
  }

  listTransfers(take = 100) {
    return this.db.stockTransfer.findMany({
      include: {
        items: { include: { product: { select: { sku: true, name: true } } } },
        fromLocation: { select: { name: true } },
        toLocation: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(take, 200),
    });
  }

  // ---------- helpers ----------

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async bumpStock(tx: any, locationId: string, productId: string, delta: number, existingId?: string): Promise<void> {
    if (existingId) {
      await tx.branchStock.update({ where: { id: existingId }, data: { qty: { increment: delta } } });
    } else {
      await tx.branchStock.create({
        data: { locationId, productId, qty: delta } as Prisma.BranchStockUncheckedCreateInput,
      });
    }
  }

  private async requireLocation(id: string): Promise<Location> {
    const location = await this.db.location.findFirst({ where: { id } });
    if (!location) throw new NotFoundException('Location not found');
    return location;
  }

  private async requireProduct(id: string): Promise<void> {
    const product = await this.db.product.findFirst({ where: { id } });
    if (!product) throw new NotFoundException('Product not found');
  }
}
