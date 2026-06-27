/** Customers master-detail + loyalty (FRONTEND_DOCUMENTATION.md §2.3 Customers). */
import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LayoutService } from '@/layout/service/layout.service';
import { CustomersService } from '../services/customers.service';
import { formatMoney } from '../core/money';
import { AuthStore } from '../stores/auth.store';
import { NotifyService } from '../core/notify.service';
import { apiErrorMessage } from '../core/api';
import type { ApiCustomer, ServerTransaction } from '../core/types';

@Component({
    selector: 'pos-customers',
    standalone: true,
    host: { class: 'flex flex-col flex-1 min-h-0 h-full w-full' },
    imports: [CommonModule, FormsModule],
    template: `
        <div class="flex flex-col flex-1 min-h-0 h-full w-full">
            <div class="flex-1 min-h-0 w-full bg-surface-0 dark:bg-surface-950 p-6 overflow-auto flex flex-col gap-4">

                <!-- Page header -->
                <div class="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                        <h1 class="text-xl font-bold tracking-tight">Customers</h1>
                        <p class="text-sm text-muted-color mt-0.5">View profiles, loyalty points, and purchase history.</p>
                    </div>
                    <button type="button" class="px-4 py-2.5 rounded-xl bg-primary text-primary-contrast text-sm font-bold hover:opacity-90 active:scale-95 transition shadow-md" (click)="openNew()"><i class="pi pi-plus mr-1.5"></i>Add Customer</button>
                </div>

                <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <!-- List -->
                    <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-4 flex flex-col gap-3 shadow-sm">
                        <div class="relative">
                            <i class="pi pi-search absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-color text-sm pointer-events-none"></i>
                            <input [(ngModel)]="search" (ngModelChange)="onSearchChange()" placeholder="Search name, email, or phone" class="w-full pl-10 pr-4 py-3 rounded-xl border-2 border-surface bg-surface-0 dark:bg-surface-800 text-sm focus:border-primary focus:outline-none transition" />
                        </div>
                        <div class="flex flex-col gap-1.5 max-h-[28rem] overflow-auto">
                            <button type="button" *ngFor="let c of customers()" (click)="select(c)"
                                class="text-left px-4 py-3 rounded-xl text-sm border-2 transition"
                                [class.border-primary]="selected()?.id === c.id"
                                [class.bg-primary]="selected()?.id === c.id"
                                [class.text-primary-contrast]="selected()?.id === c.id"
                                [class.border-transparent]="selected()?.id !== c.id"
                                [class.hover:bg-surface-100]="selected()?.id !== c.id"
                                [class.dark:hover:bg-surface-800]="selected()?.id !== c.id">
                                <div class="font-semibold">{{ c.fullName }}</div>
                                <div class="text-xs opacity-80">{{ c.email || c.phone || '—' }}</div>
                            </button>
                            <p *ngIf="searching()" class="text-center text-muted-color text-xs py-6"><i class="pi pi-spin pi-spinner mr-1"></i>Searching…</p>
                            <p *ngIf="!searching() && !customers().length && search.trim()" class="text-center text-muted-color text-xs py-6">No customers match “{{ search }}”.</p>
                            <p *ngIf="!searching() && !customers().length && !search.trim()" class="text-center text-muted-color text-xs py-6">No customers yet.</p>
                        </div>
                    </div>

                    <!-- Detail -->
                    <div class="lg:col-span-2 rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-6 shadow-sm">
                        <ng-container *ngIf="selected() as c; else empty">
                            <div class="flex items-start justify-between">
                                <div>
                                    <h2 class="text-2xl font-bold">{{ c.fullName }}</h2>
                                    <p class="text-sm text-muted-color mt-0.5">{{ c.email || '—' }} · {{ c.phone || '—' }}</p>
                                    <p class="text-xs text-muted-color">Joined {{ c.createdAt | date }}</p>
                                </div>
                                <button type="button" class="px-3 py-1.5 rounded-lg border border-surface text-rose-500 text-xs font-medium hover:bg-rose-500/10 transition" (click)="remove(c)">Delete</button>
                            </div>

                            <div class="grid grid-cols-2 gap-3 mt-5">
                                <div class="rounded-xl bg-surface-0 dark:bg-surface-800 border border-surface p-4">
                                    <div class="text-xs font-semibold uppercase tracking-wider text-muted-color">Loyalty points</div>
                                    <div class="text-3xl font-extrabold mt-1">{{ points() }}</div>
                                </div>
                                <div class="rounded-xl bg-surface-0 dark:bg-surface-800 border border-surface p-4">
                                    <div class="text-xs font-semibold uppercase tracking-wider text-muted-color">Value</div>
                                    <div class="text-3xl font-extrabold mt-1">{{ money(pointValue()) }}</div>
                                </div>
                            </div>

                            <p class="text-xs text-muted-color mt-4 px-3 py-2 rounded-lg bg-surface-100 dark:bg-surface-800"><i class="pi pi-info-circle mr-1"></i> Points are redeemed at the Register — select the customer there and choose <b>Loyalty</b> as the payment method.</p>

                            <h3 class="font-bold mt-6 mb-3 text-base">Purchase History</h3>
                            <div class="overflow-auto">
                                <table class="w-full text-sm">
                                    <thead><tr class="text-left text-muted-color border-b-2 border-surface"><th class="py-2.5 font-semibold">Date</th><th class="font-semibold">ID</th><th class="text-right font-semibold">Total</th></tr></thead>
                                    <tbody>
                                        <tr *ngFor="let h of history()" class="border-b border-surface/50">
                                            <td class="py-3">{{ h.createdAt | date: 'short' }}</td>
                                            <td class="font-mono text-xs">{{ h.id.slice(0, 8) }}</td>
                                            <td class="text-right font-semibold">{{ money(h.total) }}</td>
                                        </tr>
                                        <tr *ngIf="loadingDetail()"><td colspan="3" class="text-center text-muted-color py-6"><i class="pi pi-spin pi-spinner mr-2"></i>Loading…</td></tr>
                                        <tr *ngIf="!loadingDetail() && !history().length"><td colspan="3" class="text-center text-muted-color py-6">No purchases yet</td></tr>
                                    </tbody>
                                </table>
                            </div>
                        </ng-container>
                        <ng-template #empty><div class="flex flex-col items-center gap-2 text-muted-color py-20 text-center"><i class="pi pi-user text-4xl opacity-30"></i><p class="font-medium">Select a customer to view their profile</p></div></ng-template>
                    </div>
                </div>
            </div>
        </div>

        <!-- New customer modal -->
        <div *ngIf="formOpen()" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" (click)="formOpen.set(false)">
            <div class="rounded-2xl bg-surface-0 dark:bg-surface-900 border-2 border-surface shadow-2xl p-6 w-full max-w-md" (click)="$event.stopPropagation()">
                <h3 class="font-bold text-lg mb-5">New Customer</h3>
                <form (ngSubmit)="create()" class="flex flex-col gap-4">
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Full name <span class="text-rose-500">*</span></span>
                        <input [(ngModel)]="form.fullName" name="fullName" required placeholder="Full name" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 text-sm focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Email</span>
                        <input [(ngModel)]="form.email" name="email" type="email" placeholder="Email" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 text-sm focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Phone</span>
                        <input [(ngModel)]="form.phone" name="phone" placeholder="Phone" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 text-sm focus:border-primary focus:outline-none transition" /></label>
                    <div class="flex justify-end gap-3 mt-1">
                        <button type="button" class="px-5 py-2.5 rounded-xl border-2 border-surface font-semibold text-sm hover:bg-surface-100 dark:hover:bg-surface-800 transition" (click)="formOpen.set(false)">Cancel</button>
                        <button type="submit" class="px-6 py-2.5 rounded-xl bg-primary text-primary-contrast font-bold text-sm hover:opacity-90 transition disabled:opacity-50" [disabled]="busy()">{{ busy() ? 'Adding…' : 'Add Customer' }}</button>
                    </div>
                </form>
            </div>
        </div>
    `
})
export class CustomersComponent implements OnInit, OnDestroy {
    private service = inject(CustomersService);
    private auth = inject(AuthStore);
    private notify = inject(NotifyService);
    private layout = inject(LayoutService);

    customers = signal<ApiCustomer[]>([]);
    selected = signal<ApiCustomer | null>(null);
    history = signal<ServerTransaction[]>([]);
    points = signal(0);
    search = '';
    searching = signal(false);
    busy = signal(false);
    loadingDetail = signal(false);
    formOpen = signal(false);
    form = { fullName: '', email: '', phone: '' };
    private searchTimer: ReturnType<typeof setTimeout> | null = null;

    money = (n: number) => formatMoney(n);

    pointValue = computed(() => {
        const rate = this.auth.config()?.loyaltyRedeemPointsPerCurrency ?? 1;
        return Number((this.points() / rate).toFixed(2));
    });

    constructor() {
        effect(() => {
            this.layout.setAppModalOpen(this.formOpen());
        });
    }

    ngOnInit(): void {
        // Auto-load the full customer list on entry; search narrows it down.
        this.load('');
    }

    ngOnDestroy(): void {
        this.layout.setAppModalOpen(false);
    }

    /** Open the modal with a fresh form to add a new customer. */
    openNew(): void {
        this.form = { fullName: '', email: '', phone: '' };
        this.formOpen.set(true);
    }

    /** Debounced server-side search; an empty term reloads the full list. */
    onSearchChange(): void {
        if (this.searchTimer) clearTimeout(this.searchTimer);
        const term = this.search.trim();
        this.searching.set(true);
        this.searchTimer = setTimeout(() => this.load(term), 300);
    }

    async load(search = this.search.trim()): Promise<void> {
        this.searching.set(true);
        try {
            this.customers.set(await this.service.listCustomers(search || undefined));
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.searching.set(false);
        }
    }

    async select(c: ApiCustomer): Promise<void> {
        this.selected.set(c);
        this.history.set([]);
        this.points.set(0);
        this.loadingDetail.set(true);
        try {
            const [hist, bal] = await Promise.all([this.service.purchaseHistory(c.id), this.service.loyaltyBalance(c.id)]);
            this.history.set(hist ?? []);
            this.points.set(bal?.points ?? 0);
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.loadingDetail.set(false);
        }
    }

    async create(): Promise<void> {
        if (!this.form.fullName.trim()) return;
        this.busy.set(true);
        try {
            // Email is optional — send it only when provided (an empty string fails
            // the backend's @IsEmail validation).
            await this.service.createCustomer({
                fullName: this.form.fullName.trim(),
                email: this.form.email.trim() || undefined,
                phone: this.form.phone.trim() || undefined
            });
            this.notify.success('Customer added');
            this.search = this.form.fullName.trim();
            this.form = { fullName: '', email: '', phone: '' };
            this.formOpen.set(false);
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.busy.set(false);
        }
    }

    async remove(c: ApiCustomer): Promise<void> {
        if (!(await this.notify.confirm(`Delete ${c.fullName}?`, 'Delete customer'))) return;
        try {
            await this.service.deleteCustomer(c.id);
            this.selected.set(null);
            this.notify.success('Customer deleted');
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        }
    }
}
