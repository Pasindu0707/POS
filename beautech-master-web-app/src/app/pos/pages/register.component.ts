/** POS Register — product grid + cart + payment (FRONTEND_DOCUMENTATION.md §2.3 Register). */
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { liveQuery, Subscription as DexieSub } from 'dexie';
import { db } from '../core/pos-database';
import { CartStore } from '../stores/cart.store';
import { AuthStore } from '../stores/auth.store';
import { formatMoney, lineGross, lineTotal } from '../core/money';
import { PaginationComponent } from '../components/pagination.component';
import { PaymentModalComponent } from '../components/payment-modal.component';
import { ReceiptOverlayComponent } from '../components/receipt-overlay.component';
import { BarcodeScannerDirective } from '../core/barcode-scanner.directive';
import { NotifyService } from '../core/notify.service';
import { CustomersService } from '../services/customers.service';
import type { CartLine, CheckoutReceipt, LocalCategory, LocalCustomer, LocalDiscount, LocalProduct } from '../core/types';

@Component({
    selector: 'pos-register',
    standalone: true,
    host: { class: 'flex flex-col flex-1 min-h-0 h-full w-full' },
    imports: [CommonModule, FormsModule, PaginationComponent, PaymentModalComponent, ReceiptOverlayComponent, BarcodeScannerDirective],
    template:`
        <div class="flex flex-col flex-1 min-h-0 h-full w-full">

            <div class="flex-1 min-h-0 w-full bg-surface-0 dark:bg-surface-950 p-6 overflow-auto" posBarcodeScanner (scan)="onScan($event)">

                <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">

                    <div class="lg:col-span-2 flex flex-col gap-4">

<!--                        <div>-->
<!--                            <h1 class="text-xl font-bold tracking-tight">Choose Products</h1>-->
<!--                            <p class="text-sm text-muted-color mt-0.5">Tap an item to add it to the cart.</p>-->
<!--                        </div>-->

                        <div class="relative">
                            <i class="pi pi-search absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-color text-sm pointer-events-none"></i>
                            <input [(ngModel)]="search" (ngModelChange)="onSearch()"
                                placeholder="Search product, SKU, or scan barcode"
                                class="w-full pl-10 pr-4 py-3 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-900 text-sm focus:border-primary focus:outline-none transition" />
                        </div>

                        <div class="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
                            <button type="button"
                                class="px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap border-2 transition-all"
                                [class.bg-primary]="activeCategory() === null"
                                [class.text-primary-contrast]="activeCategory() === null"
                                [class.border-primary]="activeCategory() === null"
                                [class.border-surface]="activeCategory() !== null"
                                [class.hover:border-primary]="activeCategory() !== null"
                                (click)="setCategory(null)">
                                All Items
                            </button>
                            <button type="button" *ngFor="let c of categories()"
                                class="px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap border-2 transition-all"
                                [class.bg-primary]="activeCategory() === c.id"
                                [class.text-primary-contrast]="activeCategory() === c.id"
                                [class.border-primary]="activeCategory() === c.id"
                                [class.border-surface]="activeCategory() !== c.id"
                                [class.hover:border-primary]="activeCategory() !== c.id"
                                (click)="setCategory(c.id)">
                                {{ c.name }}
                            </button>
                        </div>

                        <div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                            <button type="button" *ngFor="let p of pagedProducts()" (click)="add(p)"
                                class="group text-left rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-4 hover:border-primary hover:shadow-md active:scale-95 transition-all duration-150 flex flex-col gap-2"
                                [class.opacity-50]="p.stock_qty <= 0"
                                [class.cursor-not-allowed]="p.stock_qty <= 0">

                                <div>
                                    <div class="font-semibold text-sm leading-snug line-clamp-2">{{ p.name }}</div>
                                    <div class="text-xs text-muted-color mt-0.5">{{ p.sku }}</div>
                                </div>

                                <div *ngIf="p.discount_type"
                                    class="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium w-fit">
                                    <i class="pi pi-tag text-[9px]"></i>
                                    {{ p.discount_name || 'Discount' }} · {{ p.discount_type === 'PERCENT' ? p.discount_value + '%' : money(p.discount_value || 0) }}
                                </div>

                                <div class="flex items-end justify-between mt-auto pt-1">
                                    <span class="font-bold text-base">{{ money(p.price) }}</span>
                                    <span class="text-[11px] px-2 py-0.5 rounded-full font-medium"
                                        [class.bg-rose-100]="p.stock_qty <= 0"
                                        [class.text-rose-700]="p.stock_qty <= 0"
                                        [class.bg-amber-100]="p.stock_qty > 0 && p.stock_qty <= p.low_stock_threshold"
                                        [class.text-amber-700]="p.stock_qty > 0 && p.stock_qty <= p.low_stock_threshold"
                                        [class.bg-emerald-100]="p.stock_qty > p.low_stock_threshold"
                                        [class.text-emerald-700]="p.stock_qty > p.low_stock_threshold">
                                        {{ p.stock_qty <= 0 ? 'Out of stock' : p.stock_qty <= p.low_stock_threshold ? 'Low · ' + p.stock_qty : p.stock_qty + ' in stock' }}
                                    </span>
                                </div>

                                <div class="text-[10px] text-muted-color opacity-0 group-hover:opacity-100 transition-opacity -mt-1">
                                    Tap to add
                                </div>
                            </button>
                        </div>

                        <div *ngIf="filteredProducts().length === 0"
                            class="flex flex-col items-center gap-2 py-16 text-center text-muted-color">
                            <i class="pi pi-box text-4xl opacity-30"></i>
                            <p class="font-medium">No products found</p>
                            <p class="text-sm">Try a different category or search term. Pull catalog or add inventory to get started.</p>
                        </div>

                        <pos-pagination [page]="page()" [pageSize]="pageSize" [total]="filteredProducts().length"
                            (change)="page.set($event.page)"></pos-pagination>
                    </div>

                    <div class="rounded-2xl border border-surface bg-surface-50 dark:bg-surface-900 flex flex-col gap-0 h-fit lg:sticky lg:top-4 overflow-hidden shadow-sm">

                        <div class="flex items-center justify-between px-5 py-4 border-b border-surface">
                            <div>
                                <h2 class="font-bold text-base">Current Sale</h2>
                                <p class="text-xs text-muted-color">{{ cart.count() }} item{{ cart.count() !== 1 ? 's' : '' }}</p>
                            </div>
                            <button type="button"
                                class="text-xs font-medium text-rose-500 hover:text-rose-700 px-3 py-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950 transition"
                                [class.invisible]="!cart.lines().length"
                                (click)="clear()">
                                Clear all
                            </button>
                        </div>

                        <div class="flex flex-col gap-3 px-5 pt-4">

                            <div class="relative">
                                <label class="text-xs font-semibold text-muted-color uppercase tracking-wider block mb-1.5">Customer</label>
                                <div class="relative">
                                    <i class="pi pi-user absolute left-3 top-1/2 -translate-y-1/2 text-muted-color text-sm pointer-events-none"></i>
                                    <input [(ngModel)]="customerSearch"
                                        (ngModelChange)="custDropdown.set(true)"
                                        (focus)="custDropdown.set(true)"
                                        [placeholder]="cart.customer()?.name || 'Walk-in customer'"
                                        class="w-full pl-9 pr-4 py-2.5 rounded-xl border border-surface bg-surface-0 dark:bg-surface-800 text-sm focus:border-primary focus:outline-none transition" />
                                </div>
                                <div *ngIf="custDropdown() && filteredCustomers().length"
                                    class="absolute z-20 mt-1 w-full max-h-52 overflow-auto rounded-xl border border-surface bg-surface-0 dark:bg-surface-900 shadow-xl">
                                    <button type="button"
                                        class="flex items-center gap-2 w-full text-left px-4 py-3 text-sm hover:bg-surface-100 dark:hover:bg-surface-800 border-b border-surface transition"
                                        (click)="pickCustomer(null)">
                                        <i class="pi pi-user-minus text-muted-color text-xs"></i>
                                        Walk-in customer
                                    </button>
                                    <button type="button" *ngFor="let c of filteredCustomers()"
                                        class="flex items-center justify-between w-full text-left px-4 py-3 text-sm hover:bg-surface-100 dark:hover:bg-surface-800 transition"
                                        (click)="pickCustomer(c)">
                                        <span class="font-medium">{{ c.name }}</span>
                                        <span class="text-muted-color text-xs">{{ c.loyalty_points }} pts</span>
                                    </button>
                                </div>
                            </div>

                            <div>
                                <label class="text-xs font-semibold text-muted-color uppercase tracking-wider block mb-1.5">Bill Discount</label>
                                <div class="relative">
                                    <i class="pi pi-percentage absolute left-3 top-1/2 -translate-y-1/2 text-muted-color text-sm pointer-events-none"></i>
                                    <select [ngModel]="cart.billDiscount()?.discountId || ''" (ngModelChange)="pickBillDiscount($event)"
                                        class="w-full pl-9 pr-4 py-2.5 rounded-xl border border-surface bg-surface-0 dark:bg-surface-800 text-sm focus:border-primary focus:outline-none transition appearance-none">
                                        <option value="">No bill discount</option>
                                        <option *ngFor="let d of billDiscounts()" [value]="d.id">
                                            {{ d.name }} — {{ d.type === 'PERCENT' ? d.value + '%' : money(d.value) }} off
                                        </option>
                                    </select>
                                </div>
                            </div>

                        </div>

                        <div class="flex flex-col gap-2 max-h-96 overflow-auto px-5 py-3 mt-1">

                            <div *ngIf="!cart.lines().length"
                                class="flex flex-col items-center gap-2 py-10 text-center">
                                <div class="w-14 h-14 rounded-full bg-surface-100 dark:bg-surface-800 flex items-center justify-center mb-1">
                                    <i class="pi pi-shopping-cart text-2xl text-muted-color opacity-50"></i>
                                </div>
                                <p class="font-semibold text-sm">No items yet</p>
                                <p class="text-xs text-muted-color">Tap products on the left to start a sale.</p>
                            </div>

                            <div class="var-card rounded-xl bg-surface-0 dark:bg-surface-800 border border-surface p-3 flex flex-col gap-2" *ngFor="let l of cart.lines()">

                                <div class="flex items-start justify-between gap-2">
                                    <span class="font-semibold text-sm leading-snug line-clamp-2 flex-1">{{ l.name }}</span>
                                    <button type="button"
                                        class="flex-shrink-0 w-6 h-6 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-500 hover:bg-rose-200 dark:hover:bg-rose-900 flex items-center justify-center transition"
                                        (click)="cart.removeLine(l.lineId)"
                                        title="Remove item">
                                        <i class="pi pi-times text-[10px]"></i>
                                    </button>
                                </div>

                                <div class="flex items-center justify-between">
                                    <div class="flex items-center gap-1 bg-surface-200 dark:bg-surface-700 rounded-lg p-1">
                                        <button type="button"
                                            class="w-8 h-8 rounded-md bg-surface-0 dark:bg-surface-900 font-bold text-lg leading-none hover:bg-surface-100 dark:hover:bg-surface-800 transition flex items-center justify-center shadow-sm"
                                            (click)="cart.decrement(l.lineId)">−</button>
                                        <span class="w-10 text-center font-semibold text-sm">{{ l.qty }}</span>
                                        <button type="button"
                                            class="w-8 h-8 rounded-md bg-surface-0 dark:bg-surface-900 font-bold text-lg leading-none hover:bg-surface-100 dark:hover:bg-surface-800 transition flex items-center justify-center shadow-sm"
                                            (click)="cart.increment(l.lineId)">+</button>
                                    </div>
                                    <span class="font-bold text-base">{{ money(lineTotal(l)) }}</span>
                                </div>

                                <div class="flex items-center gap-2">
                                    <label class="text-[11px] text-muted-color font-medium whitespace-nowrap">Line discount</label>
                                    <input type="number" min="0"
                                        class="flex-1 px-2 py-1 text-xs rounded-lg border border-surface bg-surface-50 dark:bg-surface-900 focus:border-primary focus:outline-none"
                                        [ngModel]="l.discountSnapshot"
                                        (ngModelChange)="setLineDiscount(l.lineId, $event)" />
                                    <span class="text-[11px] text-muted-color whitespace-nowrap">of {{ money(lineGross(l)) }}</span>
                                </div>
                            </div>
                        </div>

                        <div class="border-t border-surface mx-5 pt-3 pb-2 flex flex-col gap-1.5">
                            <div class="flex justify-between text-sm text-muted-color">
                                <span>Subtotal</span>
                                <span>{{ money(cart.totals().subtotal) }}</span>
                            </div>
                            <div class="flex justify-between text-sm text-muted-color">
                                <span>Discount</span>
                                <span class="text-emerald-600 font-medium">−{{ money(cart.totals().discountTotal) }}</span>
                            </div>
                            <div class="flex justify-between text-sm text-muted-color">
                                <span>Tax</span>
                                <span>{{ money(cart.totals().taxTotal) }}</span>
                            </div>
                            <div class="flex justify-between font-bold text-xl mt-2 text-surface-900 dark:text-surface-0">
                                <span>Total</span>
                                <span>{{ money(cart.totals().total) }}</span>
                            </div>
                        </div>

                        <div class="px-5 pb-5 pt-2">
                            <button type="button"
                                class="w-full py-4 rounded-xl bg-primary text-primary-contrast font-bold text-base disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-90 active:scale-[0.98] transition-all shadow-md"
                                [disabled]="!cart.lines().length"
                                (click)="openPayment()">
                                <span *ngIf="cart.lines().length">Continue to Payment — {{ money(cart.totals().total) }}</span>
                                <span *ngIf="!cart.lines().length">Add items to continue</span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <pos-payment-modal [open]="paymentOpen()" [cart]="cart.effectiveLines()" [totals]="cart.totals()" [customer]="cart.customer()"
            (complete)="onPaid($event)" (close)="paymentOpen.set(false)"></pos-payment-modal>

        <pos-receipt-overlay *ngIf="receipt()" [receipt]="receipt()!" [productNames]="productNames()"
            [cashierName]="cashierName" [customerName]="cart.customer()?.name || ''" (close)="dismissReceipt()"></pos-receipt-overlay>
    `
})
export class RegisterComponent implements OnInit, OnDestroy {
    cart = inject(CartStore);
    private auth = inject(AuthStore);
    private notify = inject(NotifyService);
    private customersService = inject(CustomersService);

    products = signal<LocalProduct[]>([]);
    categories = signal<LocalCategory[]>([]);
    customers = signal<LocalCustomer[]>([]);
    billDiscounts = signal<LocalDiscount[]>([]);

    activeCategory = signal<string | null>(null);
    search = '';
    private searchTerm = signal('');
    page = signal(1);
    pageSize = 12;

    customerSearch = '';
    custDropdown = signal(false);

    paymentOpen = signal(false);
    receipt = signal<CheckoutReceipt | null>(null);

    private subs: DexieSub[] = [];

    get cashierName(): string {
        return this.auth.user()?.fullName ?? '';
    }

    filteredProducts = computed(() => {
        const term = this.searchTerm().toLowerCase().trim();
        const cat = this.activeCategory();
        return this.products()
            .filter((p) => p.is_active === 1)
            .filter((p) => (cat ? p.category_id === cat : true))
            .filter((p) => (term ? p.name.toLowerCase().includes(term) || p.sku.toLowerCase().includes(term) : true));
    });

    pagedProducts = computed(() => {
        const start = (this.page() - 1) * this.pageSize;
        return this.filteredProducts().slice(start, start + this.pageSize);
    });

    filteredCustomers = computed(() => {
        const term = this.customerSearch.toLowerCase().trim();
        if (!term) return this.customers().slice(0, 8);
        return this.customers()
            .filter((c) => c.name.toLowerCase().includes(term) || (c.email ?? '').toLowerCase().includes(term) || (c.phone ?? '').includes(term))
            .slice(0, 8);
    });

    productNames = computed(() => {
        const map: Record<string, string> = {};
        for (const p of this.products()) map[p.id] = p.name;
        return map;
    });

    ngOnInit(): void {
        this.subs.push(liveQuery(() => db.products.toArray()).subscribe((p) => this.products.set(p)));
        this.subs.push(liveQuery(() => db.categories.toArray()).subscribe((c) => this.categories.set(c)));
        this.subs.push(liveQuery(() => db.customers.toArray()).subscribe((c) => this.customers.set(c)));
        this.subs.push(
            liveQuery(() => db.discounts.where('scope').equals('BILL').toArray()).subscribe((d) =>
                this.billDiscounts.set(d.filter((x) => x.is_active === 1))
            )
        );
    }

    ngOnDestroy(): void {
        this.subs.forEach((s) => s.unsubscribe());
    }

    money = (n: number) => formatMoney(n);
    lineTotal = (l: CartLine) => lineTotal(l);
    lineGross = (l: CartLine) => lineGross(l);

    setCategory(id: string | null): void {
        this.activeCategory.set(id);
        this.page.set(1);
    }
    onSearch(): void {
        this.searchTerm.set(this.search);
        this.page.set(1);
    }

    add(p: LocalProduct): void {
        if (p.stock_qty <= 0) {
            this.notify.warning(`${p.name} is out of stock`);
        }
        this.cart.addProduct(p);
    }

    onScan(e: { code: string; matched: boolean }): void {
        if (!e.matched) this.notify.warning(`No product for barcode ${e.code}`);
    }

    setLineDiscount(lineId: string, amount: number): void {
        this.cart.setLineDiscount(lineId, Number(amount) || 0);
    }

    pickCustomer(c: LocalCustomer | null): void {
        this.cart.setCustomer(c);
        this.customerSearch = '';
        this.custDropdown.set(false);
        // The cached loyalty_points (from Dexie) can be stale, so pull the live
        // balance and refresh both the cart's customer and the dropdown list.
        if (c?.id) {
            this.customersService.loyaltyBalance(c.id)
                .then((r) => {
                    const updated: LocalCustomer = { ...c, loyalty_points: r.points };
                    this.customers.update((list) => list.map((x) => (x.id === c.id ? updated : x)));
                    if (this.cart.customer()?.id === c.id) this.cart.setCustomer(updated);
                })
                .catch(() => {});
        }
    }

    pickBillDiscount(id: string): void {
        if (!id) {
            this.cart.setBillDiscount(null);
            return;
        }
        const d = this.billDiscounts().find((x) => x.id === id);
        if (d) this.cart.setBillDiscount({ discountId: d.id, name: d.name, type: d.type, value: d.value });
    }

    clear(): void {
        this.cart.clear();
    }

    openPayment(): void {
        if (!this.cart.lines().length) return;
        this.paymentOpen.set(true);
    }

    onPaid(receipt: CheckoutReceipt): void {
        this.paymentOpen.set(false);
        this.receipt.set(receipt);
        this.notify.success('Payment complete');
        this.cart.clear();
    }

    dismissReceipt(): void {
        this.receipt.set(null);
    }
}
