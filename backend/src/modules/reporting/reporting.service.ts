import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TENANT_PRISMA, TenantPrismaClient } from '../../prisma/tenant-prisma.provider';
import { TenantContextService } from '../../common/tenant-context/tenant-context.service';

/**
 * Optimized raw-SQL aggregates. Raw queries bypass the tenant extension, so
 * EVERY statement here binds tenant_id explicitly as the first predicate —
 * this is the one module where that responsibility is manual.
 */
@Injectable()
export class ReportingService {
  constructor(
    @Inject(TENANT_PRISMA) private readonly db: TenantPrismaClient,
    private readonly tenantContext: TenantContextService,
  ) {}

  /** Daily sales performance for a single calendar day. */
  async dailySales(day: Date) {
    const tenantId = this.tenantContext.requireTenantId();
    const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()));
    const end = new Date(start.getTime() + 86_400_000);

    const rows = await this.db.$queryRaw<
      {
        transaction_count: number;
        gross_sales: Prisma.Decimal;
        tax_collected: Prisma.Decimal;
        discounts_given: Prisma.Decimal;
        avg_ticket: Prisma.Decimal;
      }[]
    >`
      SELECT COUNT(*)::int                       AS transaction_count,
             COALESCE(SUM(total), 0)             AS gross_sales,
             COALESCE(SUM(tax_total), 0)         AS tax_collected,
             COALESCE(SUM(discount_total), 0)    AS discounts_given,
             COALESCE(AVG(total), 0)             AS avg_ticket
      FROM public.transactions
      WHERE tenant_id = ${tenantId}::uuid
        AND status = 'COMPLETED'
        AND created_at >= ${start} AND created_at < ${end}`;

    const r = rows[0];
    return {
      date: start.toISOString().slice(0, 10),
      transactionCount: r.transaction_count,
      grossSales: r.gross_sales.toFixed(2),
      taxCollected: r.tax_collected.toFixed(2),
      discountsGiven: r.discounts_given.toFixed(2),
      avgTicket: r.avg_ticket.toFixed(2),
    };
  }

  /** Revenue per shift within a date range (sales attributed to clock window). */
  async shiftSummaries(from: Date, to: Date) {
    const tenantId = this.tenantContext.requireTenantId();
    const rows = await this.db.$queryRaw<
      {
        shift_id: string;
        employee_id: string;
        full_name: string;
        clock_in: Date;
        clock_out: Date | null;
        transaction_count: number;
        revenue: Prisma.Decimal;
      }[]
    >`
      SELECT s.id            AS shift_id,
             s.employee_id,
             u.full_name,
             s.clock_in,
             s.clock_out,
             COUNT(t.id)::int AS transaction_count,
             COALESCE(SUM(t.total), 0) AS revenue
      FROM public.shifts s
      JOIN public.users u
        ON u.id = s.employee_id AND u.tenant_id = s.tenant_id
      LEFT JOIN public.transactions t
        ON t.tenant_id = s.tenant_id
       AND t.employee_id = s.employee_id
       AND t.status = 'COMPLETED'
       AND t.created_at >= s.clock_in
       AND t.created_at <= COALESCE(s.clock_out, NOW())
      WHERE s.tenant_id = ${tenantId}::uuid
        AND s.clock_in >= ${from} AND s.clock_in < ${to}
      GROUP BY s.id, s.employee_id, u.full_name, s.clock_in, s.clock_out
      ORDER BY s.clock_in DESC`;

    return rows.map((r) => ({
      shiftId: r.shift_id,
      employeeId: r.employee_id,
      employeeName: r.full_name,
      clockIn: r.clock_in,
      clockOut: r.clock_out,
      transactionCount: r.transaction_count,
      revenue: r.revenue.toFixed(2),
    }));
  }

  /** Tax liability collected per day across a date range. */
  async taxLiabilities(from: Date, to: Date) {
    const tenantId = this.tenantContext.requireTenantId();
    const rows = await this.db.$queryRaw<{ day: Date; tax_collected: Prisma.Decimal }[]>`
      SELECT DATE(created_at) AS day,
             COALESCE(SUM(tax_total), 0) AS tax_collected
      FROM public.transactions
      WHERE tenant_id = ${tenantId}::uuid
        AND status IN ('COMPLETED', 'PARTIALLY_REFUNDED')
        AND created_at >= ${from} AND created_at < ${to}
      GROUP BY DATE(created_at)
      ORDER BY day`;

    return rows.map((r) => ({ day: r.day, taxCollected: r.tax_collected.toFixed(2) }));
  }

  /** Top-moving SKUs by units sold within a date range. */
  async topSkus(from: Date, to: Date, limit = 10) {
    const tenantId = this.tenantContext.requireTenantId();
    const rows = await this.db.$queryRaw<
      { sku: string; name: string; units_sold: number; revenue: Prisma.Decimal }[]
    >`
      SELECT p.sku,
             p.name,
             SUM(li.qty)::int AS units_sold,
             COALESCE(SUM(li.line_total), 0) AS revenue
      FROM public.line_items li
      JOIN public.products p
        ON p.id = li.product_id AND p.tenant_id = li.tenant_id
      JOIN public.transactions t
        ON t.id = li.transaction_id AND t.tenant_id = li.tenant_id
      WHERE li.tenant_id = ${tenantId}::uuid
        AND t.status = 'COMPLETED'
        AND t.created_at >= ${from} AND t.created_at < ${to}
      GROUP BY p.sku, p.name
      ORDER BY units_sold DESC
      LIMIT ${Math.min(limit, 100)}`;

    return rows.map((r) => ({
      sku: r.sku,
      name: r.name,
      unitsSold: r.units_sold,
      revenue: r.revenue.toFixed(2),
    }));
  }

  /** Revenue, ticket count and average ticket per branch within a date range. */
  async salesByBranch(from: Date, to: Date) {
    const tenantId = this.tenantContext.requireTenantId();
    const rows = await this.db.$queryRaw<
      {
        branch_id: string | null;
        branch_name: string | null;
        transaction_count: number;
        revenue: Prisma.Decimal;
        avg_ticket: Prisma.Decimal;
      }[]
    >`
      SELECT t.branch_id,
             l.name AS branch_name,
             COUNT(*)::int            AS transaction_count,
             COALESCE(SUM(t.total), 0) AS revenue,
             COALESCE(AVG(t.total), 0) AS avg_ticket
      FROM public.transactions t
      LEFT JOIN public.locations l
        ON l.id = t.branch_id AND l.tenant_id = t.tenant_id
      WHERE t.tenant_id = ${tenantId}::uuid
        AND t.status = 'COMPLETED'
        AND t.created_at >= ${from} AND t.created_at < ${to}
      GROUP BY t.branch_id, l.name
      ORDER BY revenue DESC`;

    return rows.map((r) => ({
      branchId: r.branch_id,
      branchName: r.branch_name ?? 'Unassigned',
      transactionCount: r.transaction_count,
      revenue: r.revenue.toFixed(2),
      avgTicket: r.avg_ticket.toFixed(2),
    }));
  }

  /** Settled payment totals split by tender type within a date range. */
  async paymentMethodBreakdown(from: Date, to: Date) {
    const tenantId = this.tenantContext.requireTenantId();
    const rows = await this.db.$queryRaw<
      { method: string; payment_count: number; total: Prisma.Decimal }[]
    >`
      SELECT p.method,
             COUNT(*)::int            AS payment_count,
             COALESCE(SUM(p.amount), 0) AS total
      FROM public.payments p
      JOIN public.transactions t
        ON t.id = p.transaction_id AND t.tenant_id = p.tenant_id
      WHERE p.tenant_id = ${tenantId}::uuid
        AND p.status = 'PAID'
        AND t.status = 'COMPLETED'
        AND t.created_at >= ${from} AND t.created_at < ${to}
      GROUP BY p.method
      ORDER BY total DESC`;

    return rows.map((r) => ({
      method: r.method,
      paymentCount: r.payment_count,
      total: r.total.toFixed(2),
    }));
  }

  /** Stock units, low-stock count and retail value held at each location. */
  async stockByLocation() {
    const tenantId = this.tenantContext.requireTenantId();
    const rows = await this.db.$queryRaw<
      {
        location_id: string;
        location_name: string;
        location_type: string;
        product_count: number;
        units: number;
        low_stock_items: number;
        stock_value: Prisma.Decimal;
      }[]
    >`
      SELECT l.id   AS location_id,
             l.name AS location_name,
             l.type AS location_type,
             COALESCE(COUNT(DISTINCT CASE WHEN bs.qty > 0 THEN bs.product_id END), 0)::int AS product_count,
             COALESCE(SUM(bs.qty), 0)::int AS units,
             COALESCE(SUM(CASE WHEN bs.qty > 0 AND bs.qty <= p.low_stock_threshold THEN 1 ELSE 0 END), 0)::int AS low_stock_items,
             COALESCE(SUM(bs.qty * p.price), 0) AS stock_value
      FROM public.locations l
      LEFT JOIN public.branch_stock bs
        ON bs.location_id = l.id AND bs.tenant_id = l.tenant_id
      LEFT JOIN public.products p
        ON p.id = bs.product_id AND p.tenant_id = bs.tenant_id
      WHERE l.tenant_id = ${tenantId}::uuid
      GROUP BY l.id, l.name, l.type
      ORDER BY l.type, l.name`;

    return rows.map((r) => ({
      locationId: r.location_id,
      locationName: r.location_name,
      locationType: r.location_type,
      productCount: r.product_count,
      units: r.units,
      lowStockItems: r.low_stock_items,
      stockValue: r.stock_value.toFixed(2),
    }));
  }
}
