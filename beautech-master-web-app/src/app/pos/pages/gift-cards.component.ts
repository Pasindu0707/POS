/** Gift card lifecycle (FRONTEND_DOCUMENTATION.md §2.3 GiftCards). */
import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LayoutService } from '@/layout/service/layout.service';
import { GiftCardsService } from '../services/gift-cards.service';
import { formatMoney } from '../core/money';
import { NotifyService } from '../core/notify.service';
import { apiErrorMessage } from '../core/api';
import type { GiftCard } from '../core/types';

@Component({
    selector: 'pos-gift-cards',
    standalone: true,
    host: { class: 'flex flex-col flex-1 min-h-0 h-full w-full' },
    imports: [CommonModule, FormsModule],
    template: `
        <div class="flex flex-col flex-1 min-h-0 h-full w-full">
            <div class="flex-1 min-h-0 w-full bg-surface-0 dark:bg-surface-950 p-6 overflow-auto flex flex-col gap-4">

                <!-- Page header -->
                <div class="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                        <h1 class="text-xl font-bold tracking-tight">Gift Cards</h1>
                        <p class="text-sm text-muted-color mt-0.5">Issue, top-up, and manage store gift cards.</p>
                    </div>
                    <button type="button" class="px-4 py-2.5 rounded-xl bg-primary text-primary-contrast text-sm font-bold hover:opacity-90 active:scale-95 transition shadow-md" (click)="openIssue()"><i class="pi pi-plus mr-1.5"></i>Issue Gift Card</button>
                </div>

                <!-- Stat cards -->
                <div class="grid grid-cols-2 gap-4">
                    <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 shadow-sm">
                        <div class="text-xs font-semibold uppercase tracking-wider text-muted-color">Active cards</div>
                        <div class="text-3xl font-extrabold mt-1">{{ activeCount() }}</div>
                    </div>
                    <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 shadow-sm">
                        <div class="text-xs font-semibold uppercase tracking-wider text-muted-color">Outstanding balance</div>
                        <div class="text-3xl font-extrabold mt-1">{{ money(outstanding()) }}</div>
                    </div>
                </div>

                <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 overflow-auto shadow-sm">
                    <table class="w-full text-sm">
                        <thead><tr class="text-left text-muted-color border-b-2 border-surface"><th class="py-2.5 font-semibold">Code</th><th class="text-right font-semibold">Balance</th><th class="font-semibold">Status</th><th class="font-semibold">Issued</th><th class="text-right font-semibold">Actions</th></tr></thead>
                        <tbody>
                            <tr *ngFor="let g of cards()" class="border-b border-surface/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition">
                                <td class="py-3 font-mono text-xs">{{ g.code }}</td>
                                <td class="text-right font-semibold">{{ money(g.balance) }}</td>
                                <td><span class="text-[11px] px-2.5 py-1 rounded-full font-medium" [class.bg-emerald-100]="g.isActive" [class.text-emerald-700]="g.isActive" [class.bg-surface-200]="!g.isActive">{{ g.isActive ? 'Active' : 'Inactive' }}</span></td>
                                <td>{{ g.issuedAt | date }}</td>
                                <td class="text-right whitespace-nowrap">
                                    <button type="button" class="px-3 py-1.5 rounded-lg border border-surface text-primary text-xs font-medium mr-2 hover:bg-primary/10 transition" (click)="openTopUp(g)">Top-up</button>
                                    <button type="button" *ngIf="g.isActive" class="px-3 py-1.5 rounded-lg border border-surface text-rose-500 text-xs font-medium hover:bg-rose-500/10 transition" (click)="deactivate(g)">Deactivate</button>
                                </td>
                            </tr>
                            <tr *ngIf="loading()"><td colspan="5" class="text-center text-muted-color py-8"><i class="pi pi-spin pi-spinner mr-2"></i>Loading gift cards…</td></tr>
                            <tr *ngIf="!loading() && !cards().length"><td colspan="5" class="text-center text-muted-color py-8">No gift cards yet</td></tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>

        <!-- Issue gift card modal -->
        <div *ngIf="issueOpen()" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" (click)="issueOpen.set(false)">
            <div class="rounded-2xl bg-surface-0 dark:bg-surface-900 border-2 border-surface shadow-2xl p-6 w-full max-w-md" (click)="$event.stopPropagation()">
                <h3 class="font-bold text-lg mb-5">Issue Gift Card</h3>
                <form (ngSubmit)="issue()" class="flex flex-col gap-4">
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Amount</span><input required type="number" min="1" step="0.01" [(ngModel)]="amount" name="amount" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Code (optional)</span><input [(ngModel)]="code" name="code" placeholder="Auto-generated" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <div class="flex justify-end gap-3 mt-1">
                        <button type="button" class="px-5 py-2.5 rounded-xl border-2 border-surface font-semibold text-sm hover:bg-surface-100 dark:hover:bg-surface-800 transition" (click)="issueOpen.set(false)">Cancel</button>
                        <button type="submit" class="px-6 py-2.5 rounded-xl bg-primary text-primary-contrast font-bold text-sm hover:opacity-90 transition disabled:opacity-50" [disabled]="busy()">{{ busy() ? 'Issuing…' : 'Issue' }}</button>
                    </div>
                </form>
            </div>
        </div>

        <!-- Top-up modal -->
        <div *ngIf="topUpCard()" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" (click)="topUpCard.set(null)">
            <div class="rounded-2xl bg-surface-0 dark:bg-surface-900 border-2 border-surface shadow-2xl p-6 w-full max-w-sm" (click)="$event.stopPropagation()">
                <h3 class="font-bold text-lg mb-1">Top-up Card</h3>
                <p class="text-xs text-muted-color font-mono mb-5">{{ topUpCard()!.code }}</p>
                <label class="text-xs font-semibold uppercase tracking-wider text-muted-color block mb-1.5">Amount</label>
                <input type="number" min="1" step="0.01" [(ngModel)]="topUpAmount" class="w-full px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition mb-5" placeholder="Amount" />
                <div class="flex justify-end gap-3">
                    <button type="button" class="px-5 py-2.5 rounded-xl border-2 border-surface font-semibold text-sm hover:bg-surface-100 dark:hover:bg-surface-800 transition" (click)="topUpCard.set(null)">Cancel</button>
                    <button type="button" class="px-6 py-2.5 rounded-xl bg-primary text-primary-contrast font-bold text-sm hover:opacity-90 transition disabled:opacity-50" [disabled]="topUpBusy()" (click)="topUp()">{{ topUpBusy() ? 'Applying…' : 'Apply' }}</button>
                </div>
            </div>
        </div>
    `
})
export class GiftCardsComponent implements OnInit, OnDestroy {
    private service = inject(GiftCardsService);
    private notify = inject(NotifyService);
    private layout = inject(LayoutService);

    cards = signal<GiftCard[]>([]);
    amount = 0;
    code = '';
    busy = signal(false);
    loading = signal(false);
    issueOpen = signal(false);
    topUpCard = signal<GiftCard | null>(null);
    topUpAmount = 0;
    topUpBusy = signal(false);

    money = (n: number) => formatMoney(n);
    activeCount = computed(() => this.cards().filter((c) => c.isActive).length);
    outstanding = computed(() => this.cards().filter((c) => c.isActive).reduce((s, c) => s + c.balance, 0));

    constructor() {
        effect(() => {
            this.layout.setAppModalOpen(this.issueOpen() || this.topUpCard() !== null);
        });
    }

    ngOnInit(): void {
        this.load();
    }

    ngOnDestroy(): void {
        this.layout.setAppModalOpen(false);
    }

    async load(): Promise<void> {
        this.loading.set(true);
        try {
            this.cards.set(await this.service.listGiftCards());
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.loading.set(false);
        }
    }

    /** Open the modal with a fresh form to issue a new gift card. */
    openIssue(): void {
        this.amount = 0;
        this.code = '';
        this.issueOpen.set(true);
    }

    async issue(): Promise<void> {
        if (this.amount <= 0) return;
        this.busy.set(true);
        try {
            await this.service.issueGiftCard({ amount: this.amount, code: this.code || undefined });
            this.notify.success('Gift card issued');
            this.amount = 0;
            this.code = '';
            this.issueOpen.set(false);
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.busy.set(false);
        }
    }

    openTopUp(g: GiftCard): void {
        this.topUpCard.set(g);
        this.topUpAmount = 0;
    }

    async topUp(): Promise<void> {
        const g = this.topUpCard();
        if (!g || this.topUpAmount <= 0) return;
        this.topUpBusy.set(true);
        try {
            await this.service.topUpGiftCard(g.id, this.topUpAmount);
            this.notify.success('Gift card topped up');
            this.topUpCard.set(null);
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.topUpBusy.set(false);
        }
    }

    async deactivate(g: GiftCard): Promise<void> {
        if (!(await this.notify.confirm('Deactivate this gift card?', 'Deactivate'))) return;
        try {
            await this.service.deactivateGiftCard(g.id);
            this.notify.success('Gift card deactivated');
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        }
    }
}
