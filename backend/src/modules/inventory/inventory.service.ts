import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Category, InventoryLog, Prisma, Product } from '@prisma/client';
import { TENANT_PRISMA, TenantPrismaClient } from '../../prisma/tenant-prisma.provider';
import { TenantContextService } from '../../common/tenant-context/tenant-context.service';
import { LocationsService } from '../locations/locations.service';
import { PlanLimitsService } from '../tenants/plan-limits.service';
import { CreateCategoryDto } from './dto/category.dto';
import { CreateProductDto, UpdateProductDto } from './dto/product.dto';
import { StockAdjustmentDto } from './dto/stock-adjustment.dto';
import { LOW_STOCK_EVENT, LowStockEvent } from './events/low-stock.event';

@Injectable()
export class InventoryService {
  constructor(
    @Inject(TENANT_PRISMA) private readonly db: TenantPrismaClient,
    private readonly tenantContext: TenantContextService,
    private readonly planLimits: PlanLimitsService,
    private readonly eventEmitter: EventEmitter2,
    private readonly locations: LocationsService,
  ) {}

  // ---------- Categories ----------

  createCategory(dto: CreateCategoryDto): Promise<Category> {
    return this.db.category.create({ data: { name: dto.name } as Prisma.CategoryUncheckedCreateInput });
  }

  listCategories(): Promise<Category[]> {
    return this.db.category.findMany({ orderBy: { name: 'asc' } });
  }

  async deleteCategory(id: string): Promise<Category> {
    await this.requireCategory(id);
    return this.db.category.delete({ where: { id } });
  }

  // ---------- Products ----------

  async createProduct(dto: CreateProductDto): Promise<Product> {
    await this.planLimits.assertCanAddProduct();
    if (dto.categoryId) await this.requireCategory(dto.categoryId);

    const existing = await this.db.product.findFirst({ where: { sku: dto.sku } });
    if (existing) throw new ConflictException(`SKU "${dto.sku}" already exists`);

    if (dto.discountId) await this.requireDiscount(dto.discountId);

    // The catalog entry is created with zero stock; any opening quantity is
    // placed into the creator's branch so it lives in per-location stock.
    const product = await this.db.product.create({
      data: {
        sku: dto.sku,
        name: dto.name,
        price: new Prisma.Decimal(dto.price),
        taxRate: new Prisma.Decimal(dto.taxRate ?? 0),
        costPrice: new Prisma.Decimal(dto.costPrice ?? 0),
        stockQty: 0,
        lowStockThreshold: dto.lowStockThreshold ?? 5,
        categoryId: dto.categoryId,
        discountId: dto.discountId ?? null,
      } as Prisma.ProductUncheckedCreateInput,
    });

    const opening = dto.stockQty ?? 0;
    if (opening > 0) {
      const locationId = await this.locations.actingLocationId();
      if (locationId) {
        await this.locations.addStock(locationId, {
          productId: product.id,
          changeQty: opening,
          note: 'Opening stock on product creation',
        });
      } else {
        // No branch context — keep the opening amount as the product total only.
        await this.db.product.update({ where: { id: product.id }, data: { stockQty: opening } });
      }
    }
    return this.getProduct(product.id);
  }

  async listProducts(includeInactive = false): Promise<Product[]> {
    const products = await this.db.product.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: { category: true, discount: true },
      orderBy: { name: 'asc' },
    });
    return this.withBranchStock(products);
  }

  async getProduct(id: string): Promise<Product> {
    const product = await this.db.product.findUnique({
      where: { id },
      include: { category: true, discount: true },
    });
    if (!product) throw new NotFoundException('Product not found');
    const [resolved] = await this.withBranchStock([product]);
    return resolved;
  }

  /** Override each product's stockQty with the caller's branch quantity. */
  private async withBranchStock<T extends Product>(products: T[]): Promise<T[]> {
    const locationId = await this.locations.actingLocationId();
    if (!locationId || products.length === 0) return products;
    const rows = await this.db.branchStock.findMany({
      where: { locationId, productId: { in: products.map((p) => p.id) } },
    });
    const qtyByProduct = new Map(rows.map((r) => [r.productId, r.qty]));
    return products.map((p) => ({ ...p, stockQty: qtyByProduct.get(p.id) ?? 0 }));
  }

  async updateProduct(id: string, dto: UpdateProductDto): Promise<Product> {
    const before = await this.getProduct(id);
    if (dto.categoryId) await this.requireCategory(dto.categoryId);
    if (dto.discountId) await this.requireDiscount(dto.discountId);

    const updated = await this.db.product.update({
      where: { id },
      data: {
        ...(dto.sku !== undefined && { sku: dto.sku }),
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.price !== undefined && { price: new Prisma.Decimal(dto.price) }),
        ...(dto.taxRate !== undefined && { taxRate: new Prisma.Decimal(dto.taxRate) }),
        ...(dto.costPrice !== undefined && { costPrice: new Prisma.Decimal(dto.costPrice) }),
        ...(dto.lowStockThreshold !== undefined && { lowStockThreshold: dto.lowStockThreshold }),
        ...(dto.categoryId !== undefined && { categoryId: dto.categoryId }),
        ...(dto.discountId !== undefined && { discountId: dto.discountId }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });

    // Hand prior-vs-changed snapshot to the AuditLogInterceptor (price changes are audited).
    this.tenantContext.setAuditSnapshot({
      entityId: id,
      before: { price: before.price, taxRate: before.taxRate, sku: before.sku },
      after: { price: updated.price, taxRate: updated.taxRate, sku: updated.sku },
    });
    return updated;
  }

  async deactivateProduct(id: string): Promise<Product> {
    const before = await this.getProduct(id);
    const after = await this.db.product.update({ where: { id }, data: { isActive: false } });
    this.tenantContext.setAuditSnapshot({
      entityId: id,
      before: { isActive: before.isActive },
      after: { isActive: false },
    });
    return after;
  }

  // ---------- Stock ----------

  async adjustStock(productId: string, dto: StockAdjustmentDto): Promise<Product> {
    const locationId = await this.locations.actingLocationId();
    if (!locationId) {
      throw new BadRequestException('You are not assigned to a branch — stock adjustments need one');
    }
    const before = await this.getProduct(productId); // stockQty resolved to this branch
    await this.locations.addStock(locationId, {
      productId,
      changeQty: dto.changeQty,
      note: dto.note,
    });
    const after = await this.getProduct(productId);

    this.tenantContext.setAuditSnapshot({
      entityId: productId,
      before: { stockQty: before.stockQty },
      after: { stockQty: after.stockQty },
    });
    this.emitLowStockIfNeeded(after);
    return after;
  }

  listInventoryLogs(productId?: string): Promise<InventoryLog[]> {
    return this.db.inventoryLog.findMany({
      where: productId ? { productId } : {},
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  /** Shared with the sales engine: fire the low-stock domain event. */
  emitLowStockIfNeeded(product: Pick<Product, 'id' | 'sku' | 'name' | 'stockQty' | 'lowStockThreshold' | 'tenantId'>): void {
    if (product.stockQty <= product.lowStockThreshold) {
      this.eventEmitter.emit(
        LOW_STOCK_EVENT,
        new LowStockEvent(
          product.tenantId,
          product.id,
          product.sku,
          product.name,
          product.stockQty,
          product.lowStockThreshold,
        ),
      );
    }
  }

  private async requireCategory(id: string): Promise<Category> {
    const category = await this.db.category.findUnique({ where: { id } });
    if (!category) throw new NotFoundException('Category not found');
    return category;
  }

  private async requireDiscount(id: string): Promise<void> {
    const discount = await this.db.discount.findFirst({ where: { id } });
    if (!discount) throw new BadRequestException('Discount does not exist');
    if (discount.scope !== 'PRODUCT') {
      throw new BadRequestException('Only PRODUCT-scope discounts can be assigned to a product');
    }
  }
}
