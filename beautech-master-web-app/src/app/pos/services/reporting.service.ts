/** Reporting service — 7 report endpoints (FRONTEND_DOCUMENTATION.md §7.1). */
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../core/api';
import type {
    BranchSalesRow,
    DailySalesReport,
    LocationStockRow,
    PaymentMethodRow,
    PaymentMethod,
    ShiftSummary,
    TaxLiabilityRow,
    TopSkuRow
} from '../core/types';

function toParams(params: Record<string, string | number | undefined>): Record<string, string> {
    const out: Record<string, string> = {};
    Object.entries(params).forEach(([k, v]) => {
        if (v != null) out[k] = String(v);
    });
    return out;
}

// ── Raw backend response shapes (field names differ from the UI types) ──────
interface ApiDailySales {
    transactionCount: number;
    grossSales: string;
    taxCollected: string;
    discountsGiven: string;
    avgTicket: string;
}
interface ApiTaxLiability { day: string; taxCollected: string; }
interface ApiTopSku { sku: string; name: string; unitsSold: number; revenue: string; }
interface ApiBranchSales { branchId: string; branchName: string; transactionCount: number; revenue: string; avgTicket: string; }
interface ApiPaymentMethod { method: PaymentMethod; paymentCount: number; total: string; }
interface ApiLocationStock { locationId: string; locationName: string; locationType: string; productCount: number; units: number; lowStockItems: number; stockValue: string; }
interface ApiShiftSummary { employeeId: string; employeeName: string; clockIn: string; clockOut: string | null; transactionCount: number; revenue: string; }

@Injectable({ providedIn: 'root' })
export class ReportingService {
    private http = inject(HttpClient);

    async dailySales(date: string): Promise<DailySalesReport> {
        const r = await firstValueFrom(
            this.http.get<ApiDailySales>(`${API_BASE}/reporting/daily-sales`, { params: { date } })
        );
        const totalSales = Number(r.grossSales);
        const taxCollected = Number(r.taxCollected);
        return {
            totalSales,
            transactionCount: r.transactionCount,
            averageTicket: Number(r.avgTicket),
            taxCollected,
            // Net revenue = money taken in, excluding the tax owed to the authority.
            netRevenue: Number((totalSales - taxCollected).toFixed(2))
        };
    }

    async shiftSummaries(params: { from?: string; to?: string }): Promise<ShiftSummary[]> {
        const rows = await firstValueFrom(
            this.http.get<ApiShiftSummary[]>(`${API_BASE}/reporting/shift-summaries`, { params: toParams(params) })
        );
        return (rows ?? []).map((r) => ({
            employeeId: r.employeeId,
            employeeName: r.employeeName,
            clockIn: r.clockIn,
            clockOut: r.clockOut,
            transactionCount: r.transactionCount,
            salesTotal: Number(r.revenue)
        }));
    }

    async taxLiabilities(params: { from?: string; to?: string }): Promise<TaxLiabilityRow[]> {
        const rows = await firstValueFrom(
            this.http.get<ApiTaxLiability[]>(`${API_BASE}/reporting/tax-liabilities`, { params: toParams(params) })
        );
        return (rows ?? []).map((r) => ({ date: String(r.day).slice(0, 10), amount: Number(r.taxCollected) }));
    }

    async topSkus(params: { from?: string; to?: string }): Promise<TopSkuRow[]> {
        const rows = await firstValueFrom(
            this.http.get<ApiTopSku[]>(`${API_BASE}/reporting/top-skus`, { params: toParams(params) })
        );
        return (rows ?? []).map((r) => ({ sku: r.sku, name: r.name, unitsSold: r.unitsSold, revenue: Number(r.revenue) }));
    }

    async salesByBranch(params: { from?: string; to?: string }): Promise<BranchSalesRow[]> {
        const rows = await firstValueFrom(
            this.http.get<ApiBranchSales[]>(`${API_BASE}/reporting/sales-by-branch`, { params: toParams(params) })
        );
        return (rows ?? []).map((r) => ({ branchId: r.branchId, branchName: r.branchName, total: Number(r.revenue), count: r.transactionCount }));
    }

    async paymentMethods(params: { from?: string; to?: string }): Promise<PaymentMethodRow[]> {
        const rows = await firstValueFrom(
            this.http.get<ApiPaymentMethod[]>(`${API_BASE}/reporting/payment-methods`, { params: toParams(params) })
        );
        return (rows ?? []).map((r) => ({ method: r.method, total: Number(r.total), count: r.paymentCount }));
    }

    async stockByLocation(): Promise<LocationStockRow[]> {
        const rows = await firstValueFrom(
            this.http.get<ApiLocationStock[]>(`${API_BASE}/reporting/stock-by-location`)
        );
        return (rows ?? []).map((r) => ({
            locationId: r.locationId,
            locationName: r.locationName,
            productCount: r.productCount,
            totalUnits: r.units
        }));
    }
}
