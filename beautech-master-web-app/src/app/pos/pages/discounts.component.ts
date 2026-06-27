/** Discounts table + form (FRONTEND_DOCUMENTATION.md §2.3 Discounts). */
import { Component, OnDestroy, OnInit, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LayoutService } from '@/layout/service/layout.service';
import { DiscountsService, DiscountInput } from '../services/discounts.service';
import { formatMoney } from '../core/money';
import { NotifyService } from '../core/notify.service';
import { apiErrorMessage } from '../core/api';
import type { ApiDiscount } from '../core/types';

@Component({
    selector: 'pos-discounts',
    standalone: true,
    host: { class: 'flex flex-col flex-1 min-h-0 h-full w-full' },
    imports: [CommonModule, FormsModule],
    template: `
        <div class="flex flex-col flex-1 min-h-0 h-full w-full">
            <div class="flex-1 min-h-0 w-full bg-surface-0 dark:bg-surface-950 p-6 overflow-auto flex flex-col gap-4">

                <!-- Page header -->
                <div class="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                        <h1 class="text-xl font-bold tracking-tight">Discounts</h1>
                        <p class="text-sm text-muted-color mt-0.5">Create product and bill discounts for the register.</p>
                    </div>
                    <button type="button" class="px-4 py-2.5 rounded-xl bg-primary text-primary-contrast text-sm font-bold hover:opacity-90 active:scale-95 transition shadow-md" (click)="openNew()"><i class="pi pi-plus mr-1.5"></i>Add Discount</button>
                </div>

                <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 overflow-auto shadow-sm">
                    <table class="w-full text-sm">
                        <thead><tr class="text-left text-muted-color border-b-2 border-surface"><th class="py-2.5 font-semibold">Name</th><th class="font-semibold">Type</th><th class="text-right font-semibold">Value</th><th class="font-semibold">Scope</th><th class="font-semibold">Active</th><th class="text-right font-semibold">Actions</th></tr></thead>
                        <tbody>
                            <tr *ngFor="let d of discounts()" class="border-b border-surface/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition">
                                <td class="py-3 font-medium">{{ d.name }}</td>
                                <td>{{ d.type }}</td>
                                <td class="text-right font-semibold">{{ d.type === 'PERCENT' ? d.value + '%' : money(d.value) }}</td>
                                <td><span class="text-[11px] px-2.5 py-1 rounded-full bg-surface-200 dark:bg-surface-700 font-medium">{{ d.scope }}</span></td>
                                <td><span class="text-[11px] px-2.5 py-1 rounded-full font-medium" [class.bg-emerald-100]="d.isActive" [class.text-emerald-700]="d.isActive" [class.bg-surface-200]="!d.isActive">{{ d.isActive ? 'Yes' : 'No' }}</span></td>
                                <td class="text-right whitespace-nowrap"><button type="button" class="px-3 py-1.5 rounded-lg border border-surface text-primary text-xs font-medium mr-2 hover:bg-primary/10 transition" (click)="edit(d)">Edit</button><button type="button" class="px-3 py-1.5 rounded-lg border border-surface text-rose-500 text-xs font-medium hover:bg-rose-500/10 transition" (click)="remove(d)">Delete</button></td>
                            </tr>
                            <tr *ngIf="!discounts().length"><td colspan="6" class="text-center text-muted-color py-8">No discounts yet</td></tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>

        <!-- Discount form modal -->
        <div *ngIf="formOpen()" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" (click)="reset()">
            <div class="rounded-2xl bg-surface-0 dark:bg-surface-900 border-2 border-surface shadow-2xl p-6 w-full max-w-md" (click)="$event.stopPropagation()">
                <h3 class="font-bold text-lg mb-5">{{ editingId ? 'Edit' : 'New' }} Discount</h3>
                <form (ngSubmit)="save()" class="flex flex-col gap-4">
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Name <span class="text-rose-500">*</span></span><input required [(ngModel)]="form.name" name="name" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Type</span><select [(ngModel)]="form.type" name="type" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition"><option value="PERCENT">Percent</option><option value="FIXED">Fixed</option></select></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Value <span class="text-rose-500">*</span></span><input required type="number" step="0.01" [(ngModel)]="form.value" name="value" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Scope</span><select [(ngModel)]="form.scope" name="scope" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition"><option value="PRODUCT">Product</option><option value="BILL">Bill</option></select></label>
                    <label class="flex items-center gap-2 text-sm"><input type="checkbox" [(ngModel)]="form.isActive" name="active" class="w-4 h-4" /> <span class="font-medium">Active</span></label>
                    <div class="flex justify-end gap-3 mt-1">
                        <button type="button" class="px-5 py-2.5 rounded-xl border-2 border-surface font-semibold text-sm hover:bg-surface-100 dark:hover:bg-surface-800 transition" (click)="reset()">Cancel</button>
                        <button type="submit" class="px-6 py-2.5 rounded-xl bg-primary text-primary-contrast font-bold text-sm hover:opacity-90 transition disabled:opacity-50" [disabled]="busy()">Save</button>
                    </div>
                </form>
            </div>
        </div>
    `
})
export class DiscountsComponent implements OnInit, OnDestroy {
    private service = inject(DiscountsService);
    private notify = inject(NotifyService);
    private layout = inject(LayoutService);

    discounts = signal<ApiDiscount[]>([]);
    editingId: string | null = null;
    busy = signal(false);
    formOpen = signal(false);
    form: DiscountInput = this.empty();

    money = (n: number) => formatMoney(n);

    constructor() {
        // Dim the sidebar whenever the discount modal is open (see styles.scss .layout-modal-open).
        effect(() => {
            this.layout.setAppModalOpen(this.formOpen());
        });
    }

    ngOnInit(): void {
        this.load();
    }

    ngOnDestroy(): void {
        this.layout.setAppModalOpen(false);
    }

    /** Open the modal with a fresh, empty form for a new discount. */
    openNew(): void {
        this.editingId = null;
        this.form = this.empty();
        this.formOpen.set(true);
    }

    private empty(): DiscountInput {
        return { name: '', type: 'PERCENT', value: 0, scope: 'PRODUCT', isActive: true };
    }

    async load(): Promise<void> {
        try {
            this.discounts.set(await this.service.listDiscounts());
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        }
    }

    edit(d: ApiDiscount): void {
        this.editingId = d.id;
        // value arrives as a Decimal string from the API — coerce to a number so the
        // backend's @IsNumber validation passes when saving (e.g. toggling Active).
        this.form = { name: d.name, type: d.type, value: Number(d.value), scope: d.scope, isActive: d.isActive };
        this.formOpen.set(true);
    }

    reset(): void {
        this.editingId = null;
        this.form = this.empty();
        this.formOpen.set(false);
    }

    async save(): Promise<void> {
        this.busy.set(true);
        // The number input can yield a string via ngModel; coerce defensively.
        this.form.value = Number(this.form.value);
        try {
            if (this.editingId) await this.service.updateDiscount(this.editingId, this.form);
            else await this.service.createDiscount(this.form);
            this.notify.success('Discount saved');
            this.reset();
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.busy.set(false);
        }
    }

    async remove(d: ApiDiscount): Promise<void> {
        if (!(await this.notify.confirm(`Delete ${d.name}?`, 'Delete discount'))) return;
        try {
            await this.service.deleteDiscount(d.id);
            this.notify.success('Discount deleted');
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        }
    }
}
