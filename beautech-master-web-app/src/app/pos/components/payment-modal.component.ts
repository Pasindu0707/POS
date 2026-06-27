/**
 * Split-tender payment modal (FRONTEND_DOCUMENTATION.md §2.1 PaymentModal).
 * 7 payment methods, gift card lookup, loyalty redemption, Stripe Terminal flow.
 */
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { formatMoney } from '../core/money';
import { AuthStore } from '../stores/auth.store';
import { CheckoutService } from '../services/checkout.service';
import { CustomersService } from '../services/customers.service';
import { GiftCardsService } from '../services/gift-cards.service';
import { PaymentsService } from '../services/payments.service';
import { NotifyService } from '../core/notify.service';
import { apiErrorMessage } from '../core/api';
import type { CartLine, CartTotals, CheckoutReceipt, LocalCustomer, PaymentMethod, Tender } from '../core/types';

interface MethodMeta {
    method: PaymentMethod;
    label: string;
    icon: string;
    offline: boolean;
}

type TerminalStage = 'IDLE' | 'CREATING' | 'WAITING' | 'CONFIRMING' | 'DONE' | 'ERROR';

@Component({
    selector: 'pos-payment-modal',
    standalone: true,
    imports: [CommonModule, FormsModule, DialogModule, InputNumberModule],
    template: `
        <p-dialog
            [visible]="open"
            (visibleChange)="onVisibleChange($event)"
            [modal]="true"
            [style]="{ width: '44rem', maxWidth: '95vw' }"
            header="Complete Payment"
            [draggable]="false"
            [resizable]="false">

            <div class="flex flex-col gap-5">

                <!-- ── Amount summary card ── -->
                <div class="rounded-2xl bg-gradient-to-br from-surface-100 to-surface-50 dark:from-surface-800 dark:to-surface-900 border border-surface p-5">
                    <div class="flex items-center justify-between mb-4">
                        <span class="text-sm font-semibold text-muted-color uppercase tracking-wider">Amount Due</span>
                        <span class="text-3xl font-extrabold tracking-tight">{{ money(totals.total) }}</span>
                    </div>
                    <div class="grid grid-cols-3 gap-3 text-center">
                        <div class="rounded-xl bg-surface-0 dark:bg-surface-700 p-3 shadow-sm">
                            <div class="text-xs text-muted-color mb-1">Paid so far</div>
                            <div class="font-bold text-base text-emerald-600">{{ money(tendered()) }}</div>
                        </div>
                        <div class="rounded-xl bg-surface-0 dark:bg-surface-700 p-3 shadow-sm">
                            <div class="text-xs text-muted-color mb-1">Still owed</div>
                            <div class="font-bold text-base" [class.text-rose-500]="remaining() > 0" [class.text-emerald-600]="remaining() <= 0">
                                {{ remaining() > 0 ? money(remaining()) : '—' }}
                            </div>
                        </div>
                        <div class="rounded-xl bg-surface-0 dark:bg-surface-700 p-3 shadow-sm">
                            <div class="text-xs text-muted-color mb-1">Change to return</div>
                            <div class="font-bold text-base" [class.text-emerald-600]="cashChange() > 0">
                                {{ cashChange() > 0 ? money(cashChange()) : '—' }}
                            </div>
                        </div>
                    </div>
                </div>

                <!-- ── Payment method selector ── -->
                <div>
                    <div class="text-xs font-semibold uppercase tracking-wider text-muted-color mb-3">Select Payment Method</div>
                    <div class="grid grid-cols-4 sm:grid-cols-7 gap-2">
                        <button
                            *ngFor="let m of methods"
                            type="button"
                            class="flex flex-col items-center gap-2 p-3 rounded-2xl border-2 text-center transition-all active:scale-95"
                            [class.border-primary]="selected().method === m.method"
                            [class.bg-primary]="selected().method === m.method"
                            [class.text-primary-contrast]="selected().method === m.method"
                            [class.shadow-md]="selected().method === m.method"
                            [class.border-surface]="selected().method !== m.method"
                            [class.hover:border-primary]="selected().method !== m.method"
                            [class.bg-surface-50]="selected().method !== m.method"
                            [class.dark:bg-surface-800]="selected().method !== m.method"
                            (click)="selectMethod(m)">
                            <i [class]="m.icon" class="text-2xl"></i>
                            <span class="text-[11px] font-semibold leading-tight">{{ m.label }}</span>
                        </button>
                    </div>
                </div>

                <!-- ── Method-specific input area ── -->
                <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-800 p-5">
                    <div class="text-sm font-bold mb-4 flex items-center gap-2">
                        <i [class]="selected().icon" class="text-primary"></i>
                        {{ selected().label }}
                    </div>

                    <ng-container [ngSwitch]="selected().method">

                        <!-- Gift Card -->
                        <div *ngSwitchCase="'GIFT_CARD'" class="flex flex-col gap-3">
                            <label class="text-xs font-semibold text-muted-color uppercase tracking-wider">Gift Card Code</label>
                            <div class="flex gap-2">
                                <input class="flex-1 px-4 py-3 rounded-xl border-2 border-surface bg-surface-0 dark:bg-surface-900 text-sm focus:border-primary focus:outline-none"
                                    [(ngModel)]="giftCode" placeholder="Enter or scan gift card code" />
                                <button type="button"
                                    class="px-5 py-3 rounded-xl bg-surface-900 dark:bg-surface-0 text-surface-0 dark:text-surface-900 font-semibold text-sm disabled:opacity-50 hover:opacity-80 transition"
                                    (click)="lookupGift()" [disabled]="giftBusy()">
                                    <span *ngIf="!giftBusy()">Check Balance</span>
                                    <span *ngIf="giftBusy()"><i class="pi pi-spin pi-spinner mr-1"></i>Looking up…</span>
                                </button>
                            </div>
                            <div *ngIf="giftBalance() != null"
                                class="flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-800">
                                <i class="pi pi-check-circle text-emerald-600 text-lg"></i>
                                <div>
                                    <span class="text-sm font-bold text-emerald-700">Card found!</span>
                                    <span class="text-sm text-emerald-600 ml-2">Available balance: {{ money(giftBalance()!) }}</span>
                                </div>
                            </div>
                        </div>

                        <!-- Loyalty Points -->
                        <div *ngSwitchCase="'LOYALTY'" class="flex flex-col gap-3">
                            <div class="flex items-center gap-3 px-4 py-3 rounded-xl bg-surface-100 dark:bg-surface-700 border border-surface">
                                <i class="pi pi-star-fill text-amber-500 text-xl"></i>
                                <div *ngIf="liveLoyaltyPoints() !== null; else loyaltyLoading">
                                    <div class="font-bold text-base">{{ liveLoyaltyPoints() }} points available</div>
                                    <div class="text-xs text-muted-color">Worth {{ money(loyaltyValueAvailable()) }}</div>
                                </div>
                                <ng-template #loyaltyLoading>
                                    <div>
                                        <div class="font-bold text-base flex items-center gap-2">
                                            <i class="pi pi-spin pi-spinner text-sm"></i> Loading balance…
                                        </div>
                                        <div class="text-xs text-muted-color">Fetching live points</div>
                                    </div>
                                </ng-template>
                            </div>
                            <label class="text-xs font-semibold text-muted-color uppercase tracking-wider">Points to Redeem</label>
                            <input type="number"
                                class="px-4 py-3 rounded-xl border-2 border-surface bg-surface-0 dark:bg-surface-900 text-sm focus:border-primary focus:outline-none"
                                [(ngModel)]="loyaltyPoints" [max]="liveLoyaltyPoints() ?? (customer?.loyalty_points ?? 0)" min="0"
                                placeholder="Enter number of points" />
                        </div>

                        <!-- Card Terminal -->
                        <div *ngSwitchCase="'CARD_TERMINAL'" class="flex flex-col gap-4">
                            <div class="flex items-center gap-3 px-4 py-4 rounded-xl border-2"
                                [class.border-emerald-400]="terminalStage() === 'DONE'"
                                [class.bg-emerald-50]="terminalStage() === 'DONE'"
                                [class.dark:bg-emerald-950]="terminalStage() === 'DONE'"
                                [class.border-amber-400]="terminalStage() === 'WAITING' || terminalStage() === 'CONFIRMING'"
                                [class.bg-amber-50]="terminalStage() === 'WAITING' || terminalStage() === 'CONFIRMING'"
                                [class.dark:bg-amber-950]="terminalStage() === 'WAITING' || terminalStage() === 'CONFIRMING'"
                                [class.border-rose-400]="terminalStage() === 'ERROR'"
                                [class.bg-rose-50]="terminalStage() === 'ERROR'"
                                [class.dark:bg-rose-950]="terminalStage() === 'ERROR'"
                                [class.border-surface]="terminalStage() === 'IDLE' || terminalStage() === 'CREATING'">
                                <i class="pi text-2xl"
                                    [class.pi-mobile]="terminalStage() === 'IDLE'"
                                    [class.pi-spin]="terminalStage() === 'CREATING' || terminalStage() === 'WAITING' || terminalStage() === 'CONFIRMING'"
                                    [class.pi-spinner]="terminalStage() === 'CREATING' || terminalStage() === 'WAITING' || terminalStage() === 'CONFIRMING'"
                                    [class.pi-check-circle]="terminalStage() === 'DONE'"
                                    [class.text-emerald-600]="terminalStage() === 'DONE'"
                                    [class.pi-times-circle]="terminalStage() === 'ERROR'"
                                    [class.text-rose-500]="terminalStage() === 'ERROR'"></i>
                                <div>
                                    <div class="font-bold text-sm">
                                        {{ terminalStage() === 'IDLE' ? 'Ready to start' :
                                           terminalStage() === 'CREATING' ? 'Connecting to terminal…' :
                                           terminalStage() === 'WAITING' ? 'Waiting for customer to tap/insert card…' :
                                           terminalStage() === 'CONFIRMING' ? 'Confirming payment…' :
                                           terminalStage() === 'DONE' ? 'Payment captured!' : 'Payment failed — try again' }}
                                    </div>
                                    <div class="text-xs text-muted-color mt-0.5">Amount: {{ money(remaining() > 0 ? remaining() : totals.total) }}</div>
                                </div>
                            </div>
                            <button type="button"
                                class="w-full py-3.5 rounded-xl bg-primary text-primary-contrast font-bold text-sm disabled:opacity-50 hover:opacity-90 transition"
                                (click)="runTerminal()"
                                [disabled]="terminalStage() === 'WAITING' || terminalStage() === 'CONFIRMING'">
                                <i class="pi pi-mobile mr-2"></i>
                                Start Card Terminal Payment — {{ money(remaining() > 0 ? remaining() : totals.total) }}
                            </button>
                        </div>

                        <!-- Cash / Card / Bank Transfer -->
                        <div *ngSwitchDefault class="flex flex-col gap-3">
                            <label class="text-xs font-semibold text-muted-color uppercase tracking-wider">Amount to Apply</label>
                            <input type="number"
                                class="px-4 py-3 rounded-xl border-2 border-surface bg-surface-0 dark:bg-surface-900 text-sm focus:border-primary focus:outline-none"
                                [(ngModel)]="amount" min="0" step="0.01" />

                            <ng-container *ngIf="selected().method === 'CASH'">
                                <label class="text-xs font-semibold text-muted-color uppercase tracking-wider">Cash Received from Customer</label>
                                <input type="number"
                                    class="px-4 py-3 rounded-xl border-2 border-surface bg-surface-0 dark:bg-surface-900 text-lg font-bold focus:border-primary focus:outline-none"
                                    [(ngModel)]="cashReceived" min="0" step="0.01" />
                                <div class="flex items-center justify-between px-4 py-3 rounded-xl border-2"
                                    [class.border-emerald-400]="(cashReceived || 0) >= (amount || 0)"
                                    [class.bg-emerald-50]="(cashReceived || 0) >= (amount || 0)"
                                    [class.dark:bg-emerald-950]="(cashReceived || 0) >= (amount || 0)"
                                    [class.border-surface]="(cashReceived || 0) < (amount || 0)">
                                    <span class="font-semibold text-sm">Change to return to customer</span>
                                    <span class="font-extrabold text-xl" [class.text-emerald-600]="(cashReceived || 0) >= (amount || 0)">
                                        {{ money(liveChange()) }}
                                    </span>
                                </div>
                            </ng-container>
                        </div>
                    </ng-container>

                    <!-- Add tender button -->
                    <button type="button"
                        class="mt-4 w-full py-3 rounded-xl bg-surface-900 dark:bg-surface-0 text-surface-0 dark:text-surface-900 font-bold text-sm hover:opacity-80 active:scale-[0.98] transition-all"
                        (click)="addTender()">
                        <i class="pi pi-plus mr-2"></i>Add {{ selected().label }} Payment
                    </button>
                </div>

                <!-- ── Applied tenders ── -->
                <div *ngIf="tenders().length" class="flex flex-col gap-2">
                    <div class="text-xs font-semibold uppercase tracking-wider text-muted-color mb-1">Payments Applied</div>
                    <div *ngFor="let t of tenders(); let i = index"
                        class="flex items-center justify-between px-4 py-3 rounded-xl bg-surface-100 dark:bg-surface-800 border border-surface">
                        <div class="flex items-center gap-3">
                            <div class="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                                <i class="pi pi-check text-primary text-xs"></i>
                            </div>
                            <div>
                                <div class="font-semibold text-sm">{{ t.method }}</div>
                                <div *ngIf="t.cashReceived" class="text-xs text-muted-color">Received: {{ money(t.cashReceived) }}</div>
                            </div>
                        </div>
                        <div class="flex items-center gap-3">
                            <span class="font-bold text-base">{{ money(t.amount) }}</span>
                            <button type="button"
                                class="w-7 h-7 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-500 hover:bg-rose-200 dark:hover:bg-rose-900 flex items-center justify-center transition"
                                (click)="removeTender(i)" title="Remove">
                                <i class="pi pi-times text-[10px]"></i>
                            </button>
                        </div>
                    </div>
                </div>

                <!-- Error message -->
                <div *ngIf="error()"
                    class="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950 border border-rose-200 dark:border-rose-800">
                    <i class="pi pi-exclamation-triangle text-rose-500"></i>
                    <p class="text-sm text-rose-600 font-medium">{{ error() }}</p>
                </div>

            </div>

            <ng-template pTemplate="footer">
                <div class="flex items-center gap-3 w-full">
                    <button type="button"
                        class="px-5 py-3 rounded-xl border-2 border-surface font-semibold text-sm hover:bg-surface-100 dark:hover:bg-surface-800 transition"
                        (click)="close.emit()">
                        Cancel
                    </button>
                    <button type="button"
                        class="flex-1 py-3 rounded-xl bg-primary text-primary-contrast font-bold text-base disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90 active:scale-[0.98] transition-all shadow-md"
                        [disabled]="!canCharge() || busy()"
                        (click)="charge()">
                        <span *ngIf="!busy()"><i class="pi pi-lock mr-2"></i>Complete Payment — {{ money(totals.total) }}</span>
                        <span *ngIf="busy()"><i class="pi pi-spin pi-spinner mr-2"></i>Processing Payment…</span>
                    </button>
                </div>
            </ng-template>
        </p-dialog>
    `
})
export class PaymentModalComponent implements OnChanges {
    @Input() open = false;
    @Input() cart: CartLine[] = [];
    @Input() totals!: CartTotals;
    @Input() customer: LocalCustomer | null = null;
    @Output() complete = new EventEmitter<CheckoutReceipt>();
    @Output() close = new EventEmitter<void>();

    private auth = inject(AuthStore);
    private checkout = inject(CheckoutService);
    private customersService = inject(CustomersService);
    private giftCards = inject(GiftCardsService);
    private payments = inject(PaymentsService);
    private notify = inject(NotifyService);

    liveLoyaltyPoints = signal<number | null>(null);

    readonly methods: MethodMeta[] = [
        { method: 'CASH', label: 'Cash', icon: 'pi pi-money-bill', offline: true },
        { method: 'VISA', label: 'Visa', icon: 'pi pi-credit-card', offline: false },
        { method: 'MASTERCARD', label: 'Mastercard', icon: 'pi pi-credit-card', offline: false },
        { method: 'BANK_TRANSFER', label: 'Bank Transfer', icon: 'pi pi-building-columns', offline: false },
        { method: 'GIFT_CARD', label: 'Gift Card', icon: 'pi pi-gift', offline: false },
        { method: 'LOYALTY', label: 'Loyalty', icon: 'pi pi-star', offline: false },
        { method: 'CARD_TERMINAL', label: 'Card Terminal', icon: 'pi pi-mobile', offline: false }
    ];

    selected = signal<MethodMeta>(this.methods[0]);
    tenders = signal<Tender[]>([]);
    amount = 0;
    cashReceived = 0;
    giftCode = '';
    giftBalance = signal<number | null>(null);
    giftBusy = signal(false);
    loyaltyPoints = 0;
    terminalStage = signal<TerminalStage>('IDLE');
    busy = signal(false);
    error = signal<string | null>(null);

    tendered = computed(() => this.tenders().reduce((s, t) => s + t.amount, 0));
    remaining = computed(() => Number((this.totals.total - this.tendered()).toFixed(2)));
    canCharge = computed(() => this.tendered() + 1e-9 >= this.totals.total);
    /** Total change owed across all cash tenders (cash received beyond the amount applied). */
    cashChange = computed(() =>
        Number(
            this.tenders()
                .reduce((s, t) => s + (t.method === 'CASH' && t.cashReceived != null ? Math.max(0, t.cashReceived - t.amount) : 0), 0)
                .toFixed(2)
        )
    );

    /** Live change preview for the cash tender being entered (received − amount applied to the bill). */
    liveChange(): number {
        return Math.max(0, Number(((this.cashReceived || 0) - (this.amount || 0)).toFixed(2)));
    }

    private get rate(): number {
        return this.auth.config()?.loyaltyRedeemPointsPerCurrency ?? 1;
    }

    loyaltyValueAvailable(): number {
        const pts = this.liveLoyaltyPoints() ?? this.customer?.loyalty_points ?? 0;
        return Number((pts / this.rate).toFixed(2));
    }

    money(n: number): string {
        return formatMoney(n);
    }

    ngOnChanges(changes: SimpleChanges): void {
        // When the modal opens, start fresh and prefill the amount with the full
        // amount due so the cashier doesn't see a 0 they have to overwrite.
        if (changes['open'] && this.open) {
            this.tenders.set([]);
            this.terminalStage.set('IDLE');
            const due = this.totals?.total ?? 0;
            this.amount = due;
            this.cashReceived = due;
            this.liveLoyaltyPoints.set(null);
            if (this.customer?.id) {
                this.customersService.loyaltyBalance(this.customer.id)
                    .then(r => this.liveLoyaltyPoints.set(r.points))
                    .catch(() => this.liveLoyaltyPoints.set(this.customer?.loyalty_points ?? 0));
            }
        }
    }

    onVisibleChange(v: boolean): void {
        if (!v) this.close.emit();
    }

    selectMethod(m: MethodMeta): void {
        this.selected.set(m);
        this.error.set(null);
        this.amount = this.remaining() > 0 ? this.remaining() : 0;
        this.cashReceived = this.amount;
    }

    async lookupGift(): Promise<void> {
        if (!this.giftCode.trim()) return;
        this.giftBusy.set(true);
        try {
            const gc = await this.giftCards.lookupGiftCard(this.giftCode.trim());
            this.giftBalance.set(gc.balance);
            this.amount = Math.min(gc.balance, this.remaining() > 0 ? this.remaining() : gc.balance);
            (this as any)._giftId = gc.id;
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
            this.giftBalance.set(null);
        } finally {
            this.giftBusy.set(false);
        }
    }

    async runTerminal(): Promise<void> {
        const amt = this.remaining() > 0 ? this.remaining() : this.totals.total;
        try {
            this.terminalStage.set('CREATING');
            await this.payments.createConnectionToken();
            const intent = await this.payments.createTerminalIntent(amt);
            this.terminalStage.set('WAITING');
            this.terminalStage.set('CONFIRMING');
            const confirmed = await this.payments.confirmTerminalPayment(intent.id);
            this.terminalStage.set('DONE');
            this.tenders.set([
                ...this.tenders(),
                { method: 'CARD_TERMINAL', amount: amt, stripePaymentIntentId: confirmed.id }
            ]);
        } catch (e) {
            this.terminalStage.set('ERROR');
            this.notify.error(apiErrorMessage(e));
        }
    }

    addTender(): void {
        const m = this.selected();
        this.error.set(null);

        if (m.method === 'CARD_TERMINAL') {
            this.notify.info('Use "Start card payment" to add a terminal tender.');
            return;
        }

        let tender: Tender;
        if (m.method === 'GIFT_CARD') {
            if (this.giftBalance() == null) {
                this.error.set('Look up the gift card first.');
                return;
            }
            const amt = Math.min(this.amount, this.giftBalance() ?? 0);
            tender = { method: 'GIFT_CARD', amount: amt, giftCardCode: this.giftCode, giftCardId: (this as any)._giftId };
        } else if (m.method === 'LOYALTY') {
            const maxPoints = this.liveLoyaltyPoints() ?? this.customer?.loyalty_points ?? 0;
            const pts = Math.min(this.loyaltyPoints, maxPoints);
            const value = Number((pts / this.rate).toFixed(2));
            if (value <= 0) {
                this.error.set('Enter points to redeem.');
                return;
            }
            tender = { method: 'LOYALTY', amount: value, loyaltyPointsUsed: pts };
        } else if (m.method === 'CASH') {
            const due = this.remaining() > 0 ? this.remaining() : 0;
            const received = Number(this.cashReceived) || Number(this.amount) || due;
            // Only the portion up to what's still owed counts toward the bill; the rest is change.
            const applied = due > 0 ? Math.min(received, due) : received;
            tender = { method: 'CASH', amount: applied, cashReceived: received };
        } else {
            const amt = this.amount || this.remaining();
            if (amt <= 0) {
                this.error.set('Enter an amount.');
                return;
            }
            tender = { method: m.method, amount: amt };
        }

        this.tenders.set([...this.tenders(), tender]);
        this.amount = this.remaining() > 0 ? this.remaining() : 0;
        this.cashReceived = this.amount;
    }

    removeTender(i: number): void {
        this.tenders.set(this.tenders().filter((_, idx) => idx !== i));
    }

    async charge(): Promise<void> {
        if (!this.canCharge()) return;
        this.busy.set(true);
        this.error.set(null);
        const user = this.auth.user();
        if (!user) {
            this.error.set('Not authenticated');
            this.busy.set(false);
            return;
        }
        const base = {
            lines: this.cart,
            tenders: this.tenders(),
            employeeId: user.id,
            tenantId: user.tenantId,
            customerId: this.customer?.id ?? null
        };
        try {
            let receipt: CheckoutReceipt;
            if (CheckoutService.allOffline(this.tenders())) {
                receipt = await this.checkout.checkoutCash(base);
            } else {
                receipt = await this.checkout.checkoutTender(base);
            }
            this.complete.emit(receipt);
            this.reset();
        } catch (e) {
            this.error.set(apiErrorMessage(e));
        } finally {
            this.busy.set(false);
        }
    }

    private reset(): void {
        this.tenders.set([]);
        this.amount = 0;
        this.cashReceived = 0;
        this.giftCode = '';
        this.giftBalance.set(null);
        this.loyaltyPoints = 0;
        this.terminalStage.set('IDLE');
    }
}
