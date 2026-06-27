/** Multi-location stock + transfers (FRONTEND_DOCUMENTATION.md §2.3 Stock). */
import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LayoutService } from '@/layout/service/layout.service';
import { LocationsService } from '../services/locations.service';
import { CatalogService } from '../services/catalog.service';
import { PaginationComponent } from '../components/pagination.component';
import { NotifyService } from '../core/notify.service';
import { apiErrorMessage } from '../core/api';
import type { AuthBranch, LocationStock, StockTransfer } from '../core/types';

@Component({
    selector: 'pos-stock',
    standalone: true,
    host: { class: 'flex flex-col flex-1 min-h-0 h-full w-full' },
    imports: [CommonModule, FormsModule, PaginationComponent],
    template: `
        <div class="flex flex-col flex-1 min-h-0 h-full w-full">
            <div class="flex-1 min-h-0 w-full bg-surface-0 dark:bg-surface-950 p-6 overflow-auto flex flex-col gap-4">

                <!-- Page header -->
                <div class="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                        <h1 class="text-xl font-bold tracking-tight">Stock</h1>
                        <p class="text-sm text-muted-color mt-0.5">Track stock per location and move it between branches.</p>
                    </div>
                    <div class="flex gap-2">
                        <button type="button" class="px-4 py-2.5 rounded-xl bg-primary text-primary-contrast text-sm font-bold hover:opacity-90 active:scale-95 transition shadow-md" (click)="addStockOpen.set(true)"><i class="pi pi-plus mr-1.5"></i>Add Stock</button>
                        <button type="button" class="px-4 py-2.5 rounded-xl border-2 border-surface text-sm font-semibold hover:bg-surface-100 dark:hover:bg-surface-800 transition" (click)="openTransfer()"><i class="pi pi-arrow-right-arrow-left mr-1.5"></i>Transfer</button>
                    </div>
                </div>

                <!-- Location selector -->
                <div>
                    <label class="text-xs font-semibold uppercase tracking-wider text-muted-color block mb-1.5">Location</label>
                    <select [(ngModel)]="locationId" (ngModelChange)="loadStock()" class="w-full sm:w-72 px-4 py-3 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-900 text-sm focus:border-primary focus:outline-none transition">
                        <option *ngFor="let l of locations()" [ngValue]="l.id">{{ l.name }} ({{ l.type }})</option>
                    </select>
                </div>

                <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 overflow-auto shadow-sm">
                    <h3 class="font-bold mb-4 text-base">Stock on Hand</h3>
                    <table class="w-full text-sm">
                        <thead><tr class="text-left text-muted-color border-b-2 border-surface"><th class="py-2.5 font-semibold">Product</th><th class="font-semibold">SKU</th><th class="text-right font-semibold">Qty</th><th class="font-semibold">Status</th></tr></thead>
                        <tbody>
                            <tr *ngFor="let s of pagedStock()" class="border-b border-surface/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition">
                                <td class="py-3 font-medium">{{ s.name }}</td>
                                <td class="font-mono text-xs">{{ s.sku }}</td>
                                <td class="text-right font-semibold">{{ s.qty }}</td>
                                <td><span class="text-[11px] px-2.5 py-1 rounded-full font-medium" [class.bg-rose-100]="s.qty <= s.lowStockThreshold" [class.text-rose-700]="s.qty <= s.lowStockThreshold" [class.bg-emerald-100]="s.qty > s.lowStockThreshold" [class.text-emerald-700]="s.qty > s.lowStockThreshold">{{ s.qty <= s.lowStockThreshold ? 'Low' : 'OK' }}</span></td>
                            </tr>
                            <tr *ngIf="loading()"><td colspan="4" class="text-center text-muted-color py-8"><i class="pi pi-spin pi-spinner mr-2"></i>Loading stock…</td></tr>
                            <tr *ngIf="!loading() && !stock().length"><td colspan="4" class="text-center text-muted-color py-8">No stock data</td></tr>
                        </tbody>
                    </table>
                    <pos-pagination [page]="stockPage()" [pageSize]="15" [total]="stock().length" (change)="stockPage.set($event.page)"></pos-pagination>
                </div>

                <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 overflow-auto shadow-sm">
                    <h3 class="font-bold mb-4 text-base">Transfer History</h3>
                    <table class="w-full text-sm">
                        <thead><tr class="text-left text-muted-color border-b-2 border-surface"><th class="py-2.5 font-semibold">Date</th><th class="font-semibold">From</th><th class="font-semibold">To</th><th class="text-right font-semibold">Items</th></tr></thead>
                        <tbody>
                            <tr *ngFor="let t of pagedTransfers()" class="border-b border-surface/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition">
                                <td class="py-3">{{ t.createdAt | date: 'short' }}</td>
                                <td>{{ t.sourceLocationName }}</td>
                                <td>{{ t.destinationLocationName }}</td>
                                <td class="text-right font-semibold">{{ t.items.length }}</td>
                            </tr>
                            <tr *ngIf="!transfers().length"><td colspan="4" class="text-center text-muted-color py-8">No transfers yet</td></tr>
                        </tbody>
                    </table>
                    <pos-pagination [page]="transferPage()" [pageSize]="10" [total]="transfers().length" (change)="transferPage.set($event.page)"></pos-pagination>
                </div>
            </div>
        </div>

        <!-- Add stock -->
        <div *ngIf="addStockOpen()" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" (click)="addStockOpen.set(false)">
            <div class="rounded-2xl bg-surface-0 dark:bg-surface-900 border-2 border-surface shadow-2xl p-6 w-full max-w-md" (click)="$event.stopPropagation()">
                <h3 class="font-bold text-lg mb-5">Add Stock</h3>
                <form (ngSubmit)="addStock()" class="flex flex-col gap-4">
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Product <span class="text-rose-500">*</span></span>
                        <select required [(ngModel)]="addForm.productId" name="product" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition"><option value="" disabled>Select product</option><option *ngFor="let p of stock()" [value]="p.productId">{{ p.name }}</option></select></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Quantity <span class="text-rose-500">*</span></span>
                        <input required type="number" [(ngModel)]="addForm.changeQty" name="qty" placeholder="Quantity (+ to receive, − to correct)" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <input [(ngModel)]="addForm.note" name="note" placeholder="Note (optional) e.g. Supplier delivery #1042" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" />
                    <div class="flex justify-end gap-3 mt-1"><button type="button" class="px-5 py-2.5 rounded-xl border-2 border-surface font-semibold text-sm hover:bg-surface-100 dark:hover:bg-surface-800 transition" (click)="addStockOpen.set(false)">Cancel</button><button type="submit" class="px-6 py-2.5 rounded-xl bg-primary text-primary-contrast font-bold text-sm hover:opacity-90 transition disabled:opacity-50" [disabled]="addBusy()">{{ addBusy() ? 'Adding…' : 'Add' }}</button></div>
                </form>
            </div>
        </div>

        <!-- Transfer -->
        <div *ngIf="transferOpen()" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" (click)="transferOpen.set(false)">
            <div class="rounded-2xl bg-surface-0 dark:bg-surface-900 border-2 border-surface shadow-2xl p-6 w-full max-w-lg max-h-[90vh] overflow-auto" (click)="$event.stopPropagation()">
                <h3 class="font-bold text-lg mb-5">Stock Transfer</h3>
                <form (ngSubmit)="submitTransfer()" class="flex flex-col gap-4">
                    <div class="grid grid-cols-2 gap-4">
                        <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">From</span><select [(ngModel)]="transferForm.fromLocationId" name="src" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition"><option *ngFor="let l of locations()" [value]="l.id">{{ l.name }} ({{ l.type }})</option></select></label>
                        <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">To</span><select [(ngModel)]="transferForm.toLocationId" name="dst" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition"><option *ngFor="let l of locations()" [value]="l.id">{{ l.name }} ({{ l.type }})</option></select></label>
                    </div>
                    <div class="flex flex-col gap-2 max-h-64 overflow-auto rounded-xl border-2 border-surface p-3">
                        <div *ngFor="let s of stock()" class="flex items-center justify-between gap-2 text-sm">
                            <span class="truncate font-medium">{{ s.name }}</span>
                            <input type="number" min="0" [ngModel]="transferQty[s.productId] || 0" (ngModelChange)="transferQty[s.productId] = $event" [name]="'q_' + s.productId" class="w-24 px-2 py-1.5 rounded-lg border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" />
                        </div>
                    </div>
                    <div class="flex justify-end gap-3 mt-1"><button type="button" class="px-5 py-2.5 rounded-xl border-2 border-surface font-semibold text-sm hover:bg-surface-100 dark:hover:bg-surface-800 transition" (click)="transferOpen.set(false)">Cancel</button><button type="submit" class="px-6 py-2.5 rounded-xl bg-primary text-primary-contrast font-bold text-sm hover:opacity-90 transition disabled:opacity-50" [disabled]="transferBusy()">{{ transferBusy() ? 'Transferring…' : 'Transfer' }}</button></div>
                </form>
            </div>
        </div>
    `
})
export class StockComponent implements OnInit, OnDestroy {
    private locationsService = inject(LocationsService);
    private catalog = inject(CatalogService);
    private notify = inject(NotifyService);
    private layout = inject(LayoutService);

    locations = signal<AuthBranch[]>([]);
    locationId = '';
    stock = signal<LocationStock[]>([]);
    transfers = signal<StockTransfer[]>([]);
    stockPage = signal(1);
    transferPage = signal(1);
    loading = signal(false);

    addStockOpen = signal(false);
    addForm = { productId: '', changeQty: 0, note: '' };
    addBusy = signal(false);

    transferOpen = signal(false);
    transferForm = { fromLocationId: '', toLocationId: '' };
    transferQty: Record<string, number> = {};
    transferBusy = signal(false);

    constructor() {
        effect(() => {
            this.layout.setAppModalOpen(this.addStockOpen() || this.transferOpen());
        });
    }

    ngOnDestroy(): void {
        this.layout.setAppModalOpen(false);
    }

    pagedStock = computed(() => {
        const start = (this.stockPage() - 1) * 15;
        return this.stock().slice(start, start + 15);
    });
    pagedTransfers = computed(() => {
        const start = (this.transferPage() - 1) * 10;
        return this.transfers().slice(start, start + 10);
    });

    ngOnInit(): void {
        this.init();
    }

    async init(): Promise<void> {
        try {
            const locs = await this.locationsService.listLocations();
            this.locations.set(locs ?? []);
            if (locs?.length) {
                this.locationId = locs[0].id;
                this.transferForm.fromLocationId = locs[0].id;
                this.transferForm.toLocationId = locs[1]?.id ?? locs[0].id;
                await this.loadStock();
            }
            await this.loadTransfers();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        }
    }

    async loadStock(): Promise<void> {
        if (!this.locationId) return;
        this.loading.set(true);
        try {
            this.stock.set(await this.locationsService.getLocationStock(this.locationId));
            this.stockPage.set(1);
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.loading.set(false);
        }
    }

    async loadTransfers(): Promise<void> {
        try {
            const res = await this.locationsService.listTransfers({ page: 1, pageSize: 50 });
            this.transfers.set(res.rows ?? []);
        } catch {
            this.transfers.set([]);
        }
    }

    async addStock(): Promise<void> {
        if (!this.addForm.productId || !Number(this.addForm.changeQty)) return;
        this.addBusy.set(true);
        try {
            await this.locationsService.addStock(this.locationId, {
                productId: this.addForm.productId,
                changeQty: Number(this.addForm.changeQty),
                note: this.addForm.note || undefined
            });
            this.notify.success('Stock added');
            this.addStockOpen.set(false);
            this.loadStock();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.addBusy.set(false);
        }
    }

    openTransfer(): void {
        this.transferQty = {};
        this.transferOpen.set(true);
    }

    async submitTransfer(): Promise<void> {
        const items = Object.entries(this.transferQty)
            .filter(([, q]) => q > 0)
            .map(([productId, qty]) => ({ productId, qty: Number(qty) }));
        if (!items.length) {
            this.notify.warning('Add at least one item to transfer');
            return;
        }
        this.transferBusy.set(true);
        try {
            await this.locationsService.createTransfer({ ...this.transferForm, items });
            this.notify.success('Transfer created');
            this.transferOpen.set(false);
            this.loadTransfers();
            this.loadStock();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.transferBusy.set(false);
        }
    }
}
