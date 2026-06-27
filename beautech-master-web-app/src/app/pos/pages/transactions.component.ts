/** Transactions: unsynced local + settled server (FRONTEND_DOCUMENTATION.md §2.3). */
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { liveQuery, Subscription as DexieSub } from 'dexie';
import { db } from '../core/pos-database';
import { SalesService } from '../services/sales.service';
import { AuthStore } from '../stores/auth.store';
import { formatMoney } from '../core/money';
import { PaginationComponent } from '../components/pagination.component';
import { NotifyService } from '../core/notify.service';
import { apiErrorMessage } from '../core/api';
import type { LocalCustomer, LocalTransaction, ServerTransaction } from '../core/types';

/** Raw line item shape returned by GET /sales/transactions/:id (Prisma include). */
interface TxnLine {
    id: string;
    qty: number;
    lineTotal: number | string;
    product?: { name: string; sku: string };
}
interface TxnDetail extends ServerTransaction {
    lineItems?: TxnLine[];
}
/** Editable row used by the refund/amend modal. */
interface EditRow {
    id: string;
    name: string;
    sold: number;
    value: number;
    refundQty: number;
    newQty: number;
}
type ActionMode = 'refund' | 'amend' | 'void';

@Component({
    selector: 'pos-transactions',
    standalone: true,
    host: { class: 'flex flex-col flex-1 min-h-0 h-full w-full' },
    imports: [CommonModule, FormsModule, PaginationComponent],
    template: `
        <div class="flex flex-col flex-1 min-h-0 h-full w-full">
            <div class="flex-1 min-h-0 w-full bg-surface-0 dark:bg-surface-950 p-6 overflow-auto flex flex-col gap-6">

                <!-- Page header -->
                <div>
                    <h1 class="text-xl font-bold tracking-tight">Transactions</h1>
                    <p class="text-sm text-muted-color mt-0.5">Review sales, attach customers, and process refunds.</p>
                </div>

                <!-- Unsynced -->
                <section class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 shadow-sm">
                    <h2 class="font-bold mb-4 flex items-center gap-2 text-base"><i class="pi pi-cloud-upload text-amber-500"></i> Pending Sync ({{ unsynced().length }})</h2>
                    <div class="overflow-auto">
                        <table class="w-full text-sm">
                            <thead><tr class="text-left text-muted-color border-b-2 border-surface">
                                <th class="py-2.5 font-semibold">ID</th><th class="font-semibold">Date</th><th class="font-semibold">Method</th><th class="text-right font-semibold">Total</th><th class="text-center font-semibold">Status</th></tr></thead>
                            <tbody>
                                <tr *ngFor="let t of unsynced()" class="border-b border-surface/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition">
                                    <td class="py-3 font-mono text-xs">{{ t.id.slice(0, 8) }}</td>
                                    <td>{{ t.created_at | date: 'short' }}</td>
                                    <td>{{ t.payment_method }}</td>
                                    <td class="text-right font-semibold">{{ money(t.total) }}</td>
                                    <td class="text-center"><span class="text-[11px] px-2.5 py-1 rounded-full bg-amber-100 text-amber-700 font-medium">Pending sync</span></td>
                                </tr>
                                <tr *ngIf="!unsynced().length"><td colspan="5" class="text-center text-muted-color py-6">All transactions synced ✓</td></tr>
                            </tbody>
                        </table>
                    </div>
                </section>

                <!-- Settled -->
                <section class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 shadow-sm">
                    <h2 class="font-bold mb-4 flex items-center gap-2 text-base"><i class="pi pi-check-circle text-emerald-500"></i> Settled Transactions</h2>
                    <div *ngIf="error()" class="text-sm text-rose-600 mb-3 flex items-center gap-2"><i class="pi pi-exclamation-triangle"></i>{{ error() }}</div>
                    <div class="overflow-auto">
                        <table class="w-full text-sm">
                            <thead><tr class="text-left text-muted-color border-b-2 border-surface">
                                <th class="py-2.5 font-semibold">ID</th><th class="font-semibold">Date</th><th class="font-semibold">Customer</th><th class="font-semibold">Method</th><th class="font-semibold">Status</th><th class="text-right font-semibold">Total</th><th class="text-right font-semibold">Actions</th></tr></thead>
                            <tbody>
                                <tr *ngFor="let t of settled()" class="border-b border-surface/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition">
                                    <td class="py-3 font-mono text-xs">{{ t.id.slice(0, 8) }}</td>
                                    <td>{{ t.createdAt | date: 'short' }}</td>
                                    <td>{{ t.customerName || '—' }}</td>
                                    <td>{{ t.paymentMethod || '—' }}</td>
                                    <td><span class="text-[11px] px-2.5 py-1 rounded-full font-medium"
                                        [class.bg-emerald-100]="t.status === 'COMPLETED'" [class.text-emerald-700]="t.status === 'COMPLETED'"
                                        [class.bg-rose-100]="t.status === 'VOIDED' || t.status === 'REFUNDED'" [class.text-rose-700]="t.status === 'VOIDED' || t.status === 'REFUNDED'"
                                        [class.bg-amber-100]="t.status === 'PARTIALLY_REFUNDED'" [class.text-amber-700]="t.status === 'PARTIALLY_REFUNDED'">{{ t.status }}</span></td>
                                    <td class="text-right font-semibold">{{ money(t.total) }}</td>
                                    <td class="text-right whitespace-nowrap">
                                        <button type="button" class="px-2.5 py-1 rounded-lg border border-surface text-primary text-xs mr-1.5 hover:bg-primary/10 transition" (click)="editCustomer(t)">Customer</button>
                                        <ng-container *ngIf="canManage">
                                            <button type="button" class="px-2.5 py-1 rounded-lg border border-surface text-primary text-xs mr-1.5 hover:bg-primary/10 transition disabled:opacity-40 disabled:cursor-not-allowed" [disabled]="t.status !== 'COMPLETED'" (click)="openAction(t, 'amend')">Amend</button>
                                            <button type="button" class="px-2.5 py-1 rounded-lg border border-surface text-amber-600 text-xs mr-1.5 hover:bg-amber-500/10 transition disabled:opacity-40 disabled:cursor-not-allowed" [disabled]="t.status !== 'COMPLETED' && t.status !== 'PARTIALLY_REFUNDED'" (click)="openAction(t, 'refund')">Refund</button>
                                            <button type="button" class="px-2.5 py-1 rounded-lg border border-surface text-rose-500 text-xs hover:bg-rose-500/10 transition disabled:opacity-40 disabled:cursor-not-allowed" [disabled]="t.status !== 'COMPLETED'" (click)="openAction(t, 'void')">Void</button>
                                        </ng-container>
                                    </td>
                                </tr>
                                <tr *ngIf="!settled().length && !loading()"><td colspan="7" class="text-center text-muted-color py-6">No settled transactions yet</td></tr>
                            </tbody>
                        </table>
                    </div>
                    <pos-pagination [page]="page()" [pageSize]="pageSize" [total]="total()" (change)="onPage($event.page)"></pos-pagination>
                </section>
            </div>
        </div>

        <!-- Edit customer modal -->
        <div *ngIf="editing()" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" (click)="editing.set(null)">
            <div class="rounded-2xl bg-surface-0 dark:bg-surface-900 border-2 border-surface shadow-2xl p-6 w-full max-w-md" (click)="$event.stopPropagation()">
                <h3 class="font-bold text-lg mb-4">Attach Customer</h3>
                <label class="text-xs font-semibold text-muted-color uppercase tracking-wider block mb-1.5">Customer</label>
                <select [(ngModel)]="selectedCustomerId" class="w-full px-4 py-3 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 text-sm focus:border-primary focus:outline-none transition">
                    <option value="">No customer</option>
                    <option *ngFor="let c of customers()" [value]="c.id">{{ c.name }}</option>
                </select>
                <div class="flex justify-end gap-3 mt-6">
                    <button type="button" class="px-5 py-2.5 rounded-xl border-2 border-surface font-semibold text-sm hover:bg-surface-100 dark:hover:bg-surface-800 transition" (click)="editing.set(null)">Cancel</button>
                    <button type="button" class="px-6 py-2.5 rounded-xl bg-primary text-primary-contrast font-bold text-sm hover:opacity-90 transition" (click)="saveCustomer()">Save</button>
                </div>
            </div>
        </div>

        <!-- Refund / Amend / Void modal -->
        <div *ngIf="actionTx()" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" (click)="closeAction()">
            <div class="rounded-2xl bg-surface-0 dark:bg-surface-900 border-2 border-surface shadow-2xl p-6 w-full max-w-xl max-h-[90vh] overflow-auto" (click)="$event.stopPropagation()">
                <h3 class="font-bold text-lg mb-1 capitalize">{{ mode() }} Transaction</h3>
                <p class="text-xs text-muted-color mb-5 font-mono">#{{ actionTx()?.id?.slice(0, 8) }} · {{ money(actionTx()?.total || 0) }}</p>

                <div *ngIf="loadingDetail()" class="text-center text-muted-color py-8"><i class="pi pi-spin pi-spinner mr-2"></i>Loading…</div>

                <ng-container *ngIf="!loadingDetail()">
                    <!-- Line editor (refund + amend) -->
                    <table *ngIf="mode() !== 'void'" class="w-full text-sm mb-4">
                        <thead><tr class="text-left text-muted-color border-b-2 border-surface">
                            <th class="py-2.5 font-semibold">Item</th><th class="text-right font-semibold">Sold</th>
                            <th class="text-right font-semibold">{{ mode() === 'refund' ? 'Refund qty' : 'New qty' }}</th>
                            <th class="text-right font-semibold">Line</th></tr></thead>
                        <tbody>
                            <tr *ngFor="let r of rows()" class="border-b border-surface/50">
                                <td class="py-3 font-medium">{{ r.name }}</td>
                                <td class="text-right">{{ r.sold }}</td>
                                <td class="text-right">
                                    <input *ngIf="mode() === 'refund'" type="number" min="0" [max]="r.sold" [(ngModel)]="r.refundQty"
                                        class="w-20 px-2 py-1.5 rounded-lg border-2 border-surface bg-surface-50 dark:bg-surface-800 text-right focus:border-primary focus:outline-none" />
                                    <input *ngIf="mode() === 'amend'" type="number" min="0" [(ngModel)]="r.newQty"
                                        class="w-20 px-2 py-1.5 rounded-lg border-2 border-surface bg-surface-50 dark:bg-surface-800 text-right focus:border-primary focus:outline-none" />
                                </td>
                                <td class="text-right font-semibold">{{ money(r.value) }}</td>
                            </tr>
                        </tbody>
                    </table>

                    <p *ngIf="mode() === 'amend'" class="text-xs text-muted-color mb-4 px-3 py-2 rounded-lg bg-surface-100 dark:bg-surface-800">
                        <i class="pi pi-info-circle mr-1"></i>Lowering or removing items refunds the difference; raising items books an extra cash charge.
                    </p>

                    <label class="flex flex-col gap-1.5 text-sm mb-5">
                        <span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Reason <span class="text-rose-500">*</span></span>
                        <input [(ngModel)]="reason" class="px-4 py-3 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" placeholder="Why is this change being made?" />
                    </label>

                    <div class="flex justify-end gap-3">
                        <button type="button" class="px-5 py-2.5 rounded-xl border-2 border-surface font-semibold text-sm hover:bg-surface-100 dark:hover:bg-surface-800 transition" (click)="closeAction()">Cancel</button>
                        <button type="button" class="px-6 py-2.5 rounded-xl text-white font-bold text-sm hover:opacity-90 transition disabled:opacity-50" [class.bg-rose-600]="mode() === 'void'" [class.bg-primary]="mode() !== 'void'"
                            [disabled]="busy()" (click)="submitAction()">{{ busy() ? 'Working…' : (mode() | titlecase) }}</button>
                    </div>
                </ng-container>
            </div>
        </div>
    `
})
export class TransactionsComponent implements OnInit, OnDestroy {
    private sales = inject(SalesService);
    private notify = inject(NotifyService);
    private auth = inject(AuthStore);

    unsynced = signal<LocalTransaction[]>([]);
    customers = signal<LocalCustomer[]>([]);
    allSettled = signal<ServerTransaction[]>([]);
    page = signal(1);
    pageSize = 15;
    settled = computed(() => {
        const start = (this.page() - 1) * this.pageSize;
        return this.allSettled().slice(start, start + this.pageSize);
    });
    total = computed(() => this.allSettled().length);
    loading = signal(false);
    error = signal<string | null>(null);
    editing = signal<ServerTransaction | null>(null);
    selectedCustomerId = '';

    // Refund / amend / void modal state
    actionTx = signal<ServerTransaction | null>(null);
    mode = signal<ActionMode>('refund');
    loadingDetail = signal(false);
    rows = signal<EditRow[]>([]);
    reason = '';
    busy = signal(false);

    private subs: DexieSub[] = [];

    money = (n: number) => formatMoney(n);

    get canManage(): boolean {
        const r = this.auth.role();
        return r === 'OWNER' || r === 'MANAGER';
    }

    ngOnInit(): void {
        this.subs.push(
            liveQuery(() => db.local_transactions.where('synced').equals(0).reverse().sortBy('created_at')).subscribe((t) =>
                this.unsynced.set(t)
            )
        );
        this.subs.push(liveQuery(() => db.customers.toArray()).subscribe((c) => this.customers.set(c)));
        this.load();
    }

    ngOnDestroy(): void {
        this.subs.forEach((s) => s.unsubscribe());
    }

    async load(): Promise<void> {
        this.loading.set(true);
        this.error.set(null);
        try {
            this.allSettled.set(await this.sales.listTransactions(200));
        } catch (e) {
            this.error.set(apiErrorMessage(e));
        } finally {
            this.loading.set(false);
        }
    }

    onPage(p: number): void {
        this.page.set(p);
    }

    editCustomer(t: ServerTransaction): void {
        this.selectedCustomerId = t.customerId ?? '';
        this.editing.set(t);
    }

    async saveCustomer(): Promise<void> {
        const t = this.editing();
        if (!t) return;
        try {
            await this.sales.updateTransactionCustomer(t.id, this.selectedCustomerId || null);
            this.notify.success('Transaction updated');
            this.editing.set(null);
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        }
    }

    async openAction(t: ServerTransaction, mode: ActionMode): Promise<void> {
        this.mode.set(mode);
        this.reason = '';
        this.rows.set([]);
        this.actionTx.set(t);
        if (mode === 'void') return;
        this.loadingDetail.set(true);
        try {
            const detail = (await this.sales.getTransaction(t.id)) as TxnDetail;
            const lines = detail.lineItems ?? [];
            this.rows.set(
                lines.map((l) => ({
                    id: l.id,
                    name: l.product?.name ?? l.id.slice(0, 8),
                    sold: l.qty,
                    value: Number(l.lineTotal),
                    refundQty: 0,
                    newQty: l.qty
                }))
            );
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
            this.closeAction();
        } finally {
            this.loadingDetail.set(false);
        }
    }

    closeAction(): void {
        this.actionTx.set(null);
        this.rows.set([]);
        this.reason = '';
    }

    async submitAction(): Promise<void> {
        const t = this.actionTx();
        if (!t) return;
        if (this.reason.trim().length < 3) {
            this.notify.warning('Enter a reason (at least 3 characters)');
            return;
        }
        const mode = this.mode();
        this.busy.set(true);
        try {
            if (mode === 'void') {
                await this.sales.voidTransaction(t.id, this.reason.trim());
                this.notify.success('Transaction voided');
            } else if (mode === 'refund') {
                const items = this.rows()
                    .filter((r) => r.refundQty > 0)
                    .map((r) => ({ lineItemId: r.id, qty: Number(r.refundQty) }));
                if (!items.length) {
                    this.notify.warning('Enter a quantity to refund');
                    this.busy.set(false);
                    return;
                }
                await this.sales.refundTransaction(t.id, { reason: this.reason.trim(), items });
                this.notify.success('Refund processed');
            } else {
                const items = this.rows()
                    .filter((r) => Number(r.newQty) !== r.sold)
                    .map((r) => ({ lineItemId: r.id, qty: Number(r.newQty) }));
                if (!items.length) {
                    this.notify.warning('Change at least one quantity');
                    this.busy.set(false);
                    return;
                }
                await this.sales.amendTransaction(t.id, { reason: this.reason.trim(), items });
                this.notify.success('Bill amended');
            }
            this.closeAction();
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.busy.set(false);
        }
    }
}
