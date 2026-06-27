/** Reporting dashboard with charts + tables (FRONTEND_DOCUMENTATION.md §2.3 Reports). */
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ChartModule } from 'primeng/chart';
import { ReportingService } from '../services/reporting.service';
import { formatMoney } from '../core/money';
import { NotifyService } from '../core/notify.service';
import { apiErrorMessage } from '../core/api';
import type {
    BranchSalesRow,
    DailySalesReport,
    LocationStockRow,
    PaymentMethodRow,
    ShiftSummary,
    TaxLiabilityRow,
    TopSkuRow
} from '../core/types';

@Component({
    selector: 'pos-reports',
    standalone: true,
    host: { class: 'flex flex-col flex-1 min-h-0 h-full w-full' },
    imports: [CommonModule, FormsModule, ChartModule],
    template: `
        <div class="flex flex-col flex-1 min-h-0 h-full w-full">
            <div class="flex-1 min-h-0 w-full bg-surface-0 dark:bg-surface-950 p-6 overflow-auto flex flex-col gap-4">

                <!-- Page header -->
                <div>
                    <h1 class="text-xl font-bold tracking-tight">Reports</h1>
                    <p class="text-sm text-muted-color mt-0.5">Sales, tax, stock, and staff performance at a glance.</p>
                </div>

                <!-- Date filters -->
                <div class="flex items-end gap-3 flex-wrap rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-4 shadow-sm">
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Day</span><input type="date" [(ngModel)]="date" (ngModelChange)="loadDaily()" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-0 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">From</span><input type="date" [(ngModel)]="from" (ngModelChange)="loadRange()" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-0 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">To</span><input type="date" [(ngModel)]="to" (ngModelChange)="loadRange()" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-0 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <span *ngIf="loadingDaily() || loadingRange()" class="text-sm text-muted-color flex items-center gap-1.5 pb-2.5"><i class="pi pi-spin pi-spinner"></i>Loading…</span>
                </div>

                <!-- KPIs -->
                <div class="grid grid-cols-2 md:grid-cols-5 gap-3">
                    <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 shadow-sm"><div class="text-xs font-semibold uppercase tracking-wider text-muted-color">Total sales</div><div class="text-2xl font-extrabold mt-1">{{ money(daily()?.totalSales || 0) }}</div></div>
                    <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 shadow-sm"><div class="text-xs font-semibold uppercase tracking-wider text-muted-color">Transactions</div><div class="text-2xl font-extrabold mt-1">{{ daily()?.transactionCount || 0 }}</div></div>
                    <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 shadow-sm"><div class="text-xs font-semibold uppercase tracking-wider text-muted-color">Avg ticket</div><div class="text-2xl font-extrabold mt-1">{{ money(daily()?.averageTicket || 0) }}</div></div>
                    <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 shadow-sm"><div class="text-xs font-semibold uppercase tracking-wider text-muted-color">Tax collected</div><div class="text-2xl font-extrabold mt-1">{{ money(daily()?.taxCollected || 0) }}</div></div>
                    <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 shadow-sm"><div class="text-xs font-semibold uppercase tracking-wider text-muted-color">Net revenue</div><div class="text-2xl font-extrabold mt-1">{{ money(daily()?.netRevenue || 0) }}</div></div>
                </div>

                <!-- Charts -->
                <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 shadow-sm"><h3 class="font-bold mb-4 text-base">Tax Liability</h3><p-chart type="line" [data]="taxChart()" [options]="chartOptions" height="260px"></p-chart></div>
                    <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 shadow-sm"><h3 class="font-bold mb-4 text-base">Top SKUs</h3><p-chart type="bar" [data]="skuChart()" [options]="chartOptions" height="260px"></p-chart></div>
                </div>

                <!-- Tables -->
                <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 overflow-auto shadow-sm">
                        <h3 class="font-bold mb-4 text-base">Sales by Branch</h3>
                        <table class="w-full text-sm"><thead><tr class="text-left text-muted-color border-b-2 border-surface"><th class="py-2.5 font-semibold">Branch</th><th class="text-right font-semibold">Txns</th><th class="text-right font-semibold">Total</th></tr></thead>
                        <tbody><tr *ngFor="let b of branchSales()" class="border-b border-surface/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition"><td class="py-3">{{ b.branchName }}</td><td class="text-right">{{ b.count }}</td><td class="text-right font-semibold">{{ money(b.total) }}</td></tr>
                        <tr *ngIf="loadingRange()"><td colspan="3" class="text-center text-muted-color py-6"><i class="pi pi-spin pi-spinner mr-2"></i>Loading…</td></tr>
                        <tr *ngIf="!loadingRange() && !branchSales().length"><td colspan="3" class="text-center text-muted-color py-6">No data</td></tr></tbody></table>
                    </div>
                    <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 overflow-auto shadow-sm">
                        <h3 class="font-bold mb-4 text-base">Payment Methods</h3>
                        <table class="w-full text-sm"><thead><tr class="text-left text-muted-color border-b-2 border-surface"><th class="py-2.5 font-semibold">Method</th><th class="text-right font-semibold">Count</th><th class="text-right font-semibold">Total</th></tr></thead>
                        <tbody><tr *ngFor="let p of payments()" class="border-b border-surface/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition"><td class="py-3">{{ p.method }}</td><td class="text-right">{{ p.count }}</td><td class="text-right font-semibold">{{ money(p.total) }}</td></tr>
                        <tr *ngIf="loadingRange()"><td colspan="3" class="text-center text-muted-color py-6"><i class="pi pi-spin pi-spinner mr-2"></i>Loading…</td></tr>
                        <tr *ngIf="!loadingRange() && !payments().length"><td colspan="3" class="text-center text-muted-color py-6">No data</td></tr></tbody></table>
                    </div>
                    <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 overflow-auto shadow-sm">
                        <h3 class="font-bold mb-4 text-base">Stock by Location</h3>
                        <table class="w-full text-sm"><thead><tr class="text-left text-muted-color border-b-2 border-surface"><th class="py-2.5 font-semibold">Location</th><th class="text-right font-semibold">Products</th><th class="text-right font-semibold">Units</th></tr></thead>
                        <tbody><tr *ngFor="let s of stockByLocation()" class="border-b border-surface/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition"><td class="py-3">{{ s.locationName }}</td><td class="text-right">{{ s.productCount }}</td><td class="text-right font-semibold">{{ s.totalUnits }}</td></tr>
                        <tr *ngIf="loadingRange()"><td colspan="3" class="text-center text-muted-color py-6"><i class="pi pi-spin pi-spinner mr-2"></i>Loading…</td></tr>
                        <tr *ngIf="!loadingRange() && !stockByLocation().length"><td colspan="3" class="text-center text-muted-color py-6">No data</td></tr></tbody></table>
                    </div>
                    <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 overflow-auto shadow-sm">
                        <h3 class="font-bold mb-4 text-base">Shift Summaries</h3>
                        <table class="w-full text-sm"><thead><tr class="text-left text-muted-color border-b-2 border-surface"><th class="py-2.5 font-semibold">Employee</th><th class="text-right font-semibold">Txns</th><th class="text-right font-semibold">Sales</th></tr></thead>
                        <tbody><tr *ngFor="let s of shifts()" class="border-b border-surface/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition"><td class="py-3">{{ s.employeeName }}</td><td class="text-right">{{ s.transactionCount }}</td><td class="text-right font-semibold">{{ money(s.salesTotal) }}</td></tr>
                        <tr *ngIf="loadingRange()"><td colspan="3" class="text-center text-muted-color py-6"><i class="pi pi-spin pi-spinner mr-2"></i>Loading…</td></tr>
                        <tr *ngIf="!loadingRange() && !shifts().length"><td colspan="3" class="text-center text-muted-color py-6">No data</td></tr></tbody></table>
                    </div>
                </div>

                <!-- Top SKUs detail -->
                <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 overflow-auto shadow-sm">
                    <h3 class="font-bold mb-4 text-base">Top SKUs Detail</h3>
                    <table class="w-full text-sm"><thead><tr class="text-left text-muted-color border-b-2 border-surface"><th class="py-2.5 font-semibold">SKU</th><th class="font-semibold">Name</th><th class="text-right font-semibold">Units</th><th class="text-right font-semibold">Revenue</th></tr></thead>
                    <tbody><tr *ngFor="let t of topSkus()" class="border-b border-surface/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition"><td class="py-3 font-mono text-xs">{{ t.sku }}</td><td>{{ t.name }}</td><td class="text-right">{{ t.unitsSold }}</td><td class="text-right font-semibold">{{ money(t.revenue) }}</td></tr>
                    <tr *ngIf="loadingRange()"><td colspan="4" class="text-center text-muted-color py-6"><i class="pi pi-spin pi-spinner mr-2"></i>Loading…</td></tr>
                    <tr *ngIf="!loadingRange() && !topSkus().length"><td colspan="4" class="text-center text-muted-color py-6">No data</td></tr></tbody></table>
                </div>
            </div>
        </div>
    `
})
export class ReportsComponent implements OnInit {
    private service = inject(ReportingService);
    private notify = inject(NotifyService);

    date = new Date().toISOString().slice(0, 10);
    from = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    to = new Date().toISOString().slice(0, 10);

    daily = signal<DailySalesReport | null>(null);
    tax = signal<TaxLiabilityRow[]>([]);
    topSkus = signal<TopSkuRow[]>([]);
    branchSales = signal<BranchSalesRow[]>([]);
    payments = signal<PaymentMethodRow[]>([]);
    stockByLocation = signal<LocationStockRow[]>([]);
    shifts = signal<ShiftSummary[]>([]);
    loadingDaily = signal(false);
    loadingRange = signal(false);

    chartOptions = {
        maintainAspectRatio: false,
        plugins: { legend: { display: false } }
    };

    money = (n: number) => formatMoney(n);

    taxChart = computed(() => ({
        labels: this.tax().map((r) => r.date),
        datasets: [{ label: 'Tax', data: this.tax().map((r) => r.amount), borderColor: '#2563eb', backgroundColor: 'rgba(37,99,235,0.15)', tension: 0.3, fill: true }]
    }));

    skuChart = computed(() => ({
        labels: this.topSkus().slice(0, 8).map((r) => r.name),
        datasets: [{ label: 'Units', data: this.topSkus().slice(0, 8).map((r) => r.unitsSold), backgroundColor: '#10b981' }]
    }));

    ngOnInit(): void {
        this.loadDaily();
        this.loadRange();
    }

    async loadDaily(): Promise<void> {
        this.loadingDaily.set(true);
        try {
            this.daily.set(await this.service.dailySales(this.date));
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.loadingDaily.set(false);
        }
    }

    async loadRange(): Promise<void> {
        const params = { from: this.from, to: this.to };
        this.loadingRange.set(true);
        try {
            const [tax, top, branch, pay, stock, shifts] = await Promise.all([
                this.service.taxLiabilities(params).catch(() => []),
                this.service.topSkus(params).catch(() => []),
                this.service.salesByBranch(params).catch(() => []),
                this.service.paymentMethods(params).catch(() => []),
                this.service.stockByLocation().catch(() => []),
                this.service.shiftSummaries(params).catch(() => [])
            ]);
            this.tax.set(tax ?? []);
            this.topSkus.set(top ?? []);
            this.branchSales.set(branch ?? []);
            this.payments.set(pay ?? []);
            this.stockByLocation.set(stock ?? []);
            this.shifts.set(shifts ?? []);
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.loadingRange.set(false);
        }
    }
}
