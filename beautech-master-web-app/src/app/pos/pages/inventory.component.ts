/** Inventory: product CRUD + restock (FRONTEND_DOCUMENTATION.md §2.3 Inventory). */
import { Component, OnDestroy, OnInit, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LayoutService } from '@/layout/service/layout.service';
import { CatalogService, ProductInput } from '../services/catalog.service';
import { LocationsService } from '../services/locations.service';
import { AuthStore } from '../stores/auth.store';
import { formatMoney } from '../core/money';
import { PaginationComponent } from '../components/pagination.component';
import { NotifyService } from '../core/notify.service';
import { apiErrorMessage } from '../core/api';
import type { ApiCategory, ApiDiscount, ApiProduct, AuthBranch } from '../core/types';
import { DiscountsService } from '../services/discounts.service';

@Component({
    selector: 'pos-inventory',
    standalone: true,
    host: { class: 'flex flex-col flex-1 min-h-0 h-full w-full' },
    imports: [CommonModule, FormsModule, PaginationComponent],
    template: `
        <div class="flex flex-col flex-1 min-h-0 h-full w-full">
            <div class="flex-1 min-h-0 w-full bg-surface-0 dark:bg-surface-950 p-6 overflow-auto flex flex-col gap-4">

                <!-- Page header -->
                <div class="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                        <h1 class="text-xl font-bold tracking-tight">Inventory</h1>
                        <p class="text-sm text-muted-color mt-0.5">Manage products, prices, and stock levels.</p>
                    </div>
                    <div class="flex gap-2">
                        <button type="button" class="px-4 py-2.5 rounded-xl border-2 border-surface text-sm font-semibold hover:bg-surface-100 dark:hover:bg-surface-800 transition" (click)="openCategories()"><i class="pi pi-tags mr-1.5"></i>Categories</button>
                        <button type="button" class="px-4 py-2.5 rounded-xl bg-primary text-primary-contrast text-sm font-bold hover:opacity-90 active:scale-95 transition shadow-md" (click)="openForm()"><i class="pi pi-plus mr-1.5"></i>Add Product</button>
                    </div>
                </div>

                <!-- Category chips -->
                <div class="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
                    <button type="button" class="px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap border-2 transition-all" [class.bg-primary]="cat() === null" [class.text-primary-contrast]="cat() === null"
                        [class.border-primary]="cat() === null" [class.border-surface]="cat() !== null" [class.hover:border-primary]="cat() !== null" (click)="cat.set(null)">All Items</button>
                    <button type="button" *ngFor="let c of categories()" class="px-4 py-2 rounded-full text-sm font-medium border-2 whitespace-nowrap transition-all"
                        [class.bg-primary]="cat() === c.id" [class.text-primary-contrast]="cat() === c.id" [class.border-primary]="cat() === c.id" [class.border-surface]="cat() !== c.id" [class.hover:border-primary]="cat() !== c.id"
                        (click)="cat.set(c.id)">{{ c.name }}</button>
                </div>

                <!-- Search + filter -->
                <div class="flex items-center gap-2 flex-wrap">
                    <div class="relative flex-1 min-w-48">
                        <i class="pi pi-search absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-color text-sm pointer-events-none"></i>
                        <input [(ngModel)]="search" (ngModelChange)="onSearch()" placeholder="Search product name or SKU"
                            class="w-full pl-10 pr-4 py-3 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-900 text-sm focus:border-primary focus:outline-none transition" />
                    </div>
                    <button type="button" class="px-4 py-3 rounded-xl text-sm font-medium border-2 whitespace-nowrap flex items-center gap-1.5 transition"
                        [class.bg-rose-500]="lowOnly()" [class.text-white]="lowOnly()" [class.border-rose-500]="lowOnly()" [class.border-surface]="!lowOnly()"
                        (click)="lowOnly.set(!lowOnly()); page.set(1)">
                        <i class="pi pi-exclamation-triangle"></i> Low stock only
                    </button>
                </div>

                <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 overflow-auto shadow-sm">
                    <table class="w-full text-sm">
                        <thead><tr class="text-left text-muted-color border-b-2 border-surface">
                            <th class="py-2.5 font-semibold">SKU</th><th class="font-semibold">Name</th><th class="text-right font-semibold">Price</th><th class="text-right font-semibold">Stock</th><th class="text-right font-semibold">Tax</th><th class="font-semibold">Status</th><th class="text-right font-semibold">Actions</th></tr></thead>
                        <tbody>
                            <tr *ngFor="let p of paged()" class="border-b border-surface/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition">
                                <td class="py-3 font-mono text-xs">{{ p.sku }}</td>
                                <td class="font-medium">{{ p.name }}</td>
                                <td class="text-right font-semibold">{{ money(+p.price) }}</td>
                                <td class="text-right"><span class="px-2.5 py-1 rounded-full text-[11px] font-medium" [class.bg-rose-100]="p.stockQty <= p.lowStockThreshold" [class.text-rose-700]="p.stockQty <= p.lowStockThreshold" [class.bg-emerald-100]="p.stockQty > p.lowStockThreshold" [class.text-emerald-700]="p.stockQty > p.lowStockThreshold">{{ p.stockQty }}</span></td>
                                <td class="text-right">{{ (+p.taxRate * 100) | number: '1.0-2' }}%</td>
                                <td><span class="text-[11px] px-2.5 py-1 rounded-full font-medium" [class.bg-emerald-100]="p.isActive" [class.text-emerald-700]="p.isActive" [class.bg-surface-200]="!p.isActive">{{ p.isActive ? 'Active' : 'Inactive' }}</span></td>
                                <td class="text-right whitespace-nowrap">
                                    <span class="inline-flex gap-2 justify-end">
                                        <button type="button" class="px-3 py-1.5 rounded-lg border border-surface text-primary text-xs font-medium hover:bg-primary/10 transition" (click)="openForm(p)">Edit</button>
                                        <button type="button" class="px-3 py-1.5 rounded-lg border border-surface text-amber-600 text-xs font-medium hover:bg-amber-500/10 transition" (click)="openRestock(p)">Restock</button>
                                    </span>
                                </td>
                            </tr>
                            <tr *ngIf="!paged().length"><td colspan="7" class="text-center text-muted-color py-8">No products found</td></tr>
                        </tbody>
                    </table>
                    <pos-pagination [page]="page()" [pageSize]="pageSize" [total]="filtered().length" (change)="page.set($event.page)"></pos-pagination>
                </div>
            </div>
        </div>

        <!-- Product form -->
        <div *ngIf="formOpen()" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" (click)="formOpen.set(false)">
            <div class="rounded-2xl bg-surface-0 dark:bg-surface-900 border-2 border-surface shadow-2xl p-6 w-full max-w-lg max-h-[90vh] overflow-auto" (click)="$event.stopPropagation()">
                <h3 class="font-bold text-lg mb-5">{{ editingId ? 'Edit' : 'Add' }} Product</h3>
                <form (ngSubmit)="save()" class="grid grid-cols-2 gap-4">
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">SKU <span class="text-rose-500">*</span></span><input required [(ngModel)]="form.sku" name="sku" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Name <span class="text-rose-500">*</span></span><input required [(ngModel)]="form.name" name="name" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Price <span class="text-rose-500">*</span></span><input required type="number" step="0.01" [(ngModel)]="form.price" name="price" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Tax rate (e.g. 0.08)</span><input type="number" step="0.0001" [(ngModel)]="form.taxRate" name="taxRate" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Cost price</span><input type="number" step="0.01" [(ngModel)]="form.costPrice" name="costPrice" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Low-stock threshold</span><input type="number" [(ngModel)]="form.lowStockThreshold" name="low" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Category</span>
                        <select [(ngModel)]="form.categoryId" name="cat" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition"><option [ngValue]="null">None</option><option *ngFor="let c of categories()" [ngValue]="c.id">{{ c.name }}</option></select></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Discount</span>
                        <select [(ngModel)]="form.discountId" name="disc" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition"><option [ngValue]="null">None</option><option *ngFor="let d of productDiscounts()" [ngValue]="d.id">{{ d.name }} ({{ d.type === 'PERCENT' ? d.value + '%' : money(+d.value) }})</option></select></label>
                    <div class="col-span-2 flex justify-end gap-3 mt-3">
                        <button type="button" class="px-5 py-2.5 rounded-xl border-2 border-surface font-semibold text-sm hover:bg-surface-100 dark:hover:bg-surface-800 transition" (click)="formOpen.set(false)">Cancel</button>
                        <button type="submit" class="px-6 py-2.5 rounded-xl bg-primary text-primary-contrast font-bold text-sm hover:opacity-90 transition disabled:opacity-50" [disabled]="busy()">Save</button>
                    </div>
                </form>
            </div>
        </div>

        <!-- Categories -->
        <div *ngIf="categoriesOpen()" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" (click)="categoriesOpen.set(false)">
            <div class="rounded-2xl bg-surface-0 dark:bg-surface-900 border-2 border-surface shadow-2xl p-6 w-full max-w-md" (click)="$event.stopPropagation()">
                <h3 class="font-bold text-lg mb-5">Categories</h3>
                <form (ngSubmit)="addCategory()" class="flex gap-2 mb-4">
                    <input required [(ngModel)]="newCategoryName" name="newCat" placeholder="New category name"
                        class="flex-1 px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 text-sm focus:border-primary focus:outline-none transition" />
                    <button type="submit" class="px-5 py-2.5 rounded-xl bg-primary text-primary-contrast text-sm font-bold hover:opacity-90 transition disabled:opacity-50" [disabled]="catBusy()">Add</button>
                </form>
                <div class="flex flex-col gap-2 max-h-72 overflow-auto">
                    <div *ngFor="let c of categories()" class="flex items-center justify-between rounded-xl border-2 border-surface px-4 py-2.5 text-sm">
                        <span class="font-medium">{{ c.name }}</span>
                        <button type="button" class="text-rose-500 text-xs font-medium hover:text-rose-700 transition" (click)="removeCategory(c)" [disabled]="catBusy()">Delete</button>
                    </div>
                    <p *ngIf="!categories().length" class="text-center text-muted-color py-6 text-sm">No categories yet</p>
                </div>
                <div class="flex justify-end mt-5">
                    <button type="button" class="px-5 py-2.5 rounded-xl border-2 border-surface text-sm font-semibold hover:bg-surface-100 dark:hover:bg-surface-800 transition" (click)="categoriesOpen.set(false)">Close</button>
                </div>
            </div>
        </div>

        <!-- Restock -->
        <div *ngIf="restockOpen()" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" (click)="restockOpen.set(false)">
            <div class="rounded-2xl bg-surface-0 dark:bg-surface-900 border-2 border-surface shadow-2xl p-6 w-full max-w-md" (click)="$event.stopPropagation()">
                <h3 class="font-bold text-lg mb-1">Restock</h3>
                <p class="text-sm text-muted-color mb-5">{{ restockProduct?.name }}</p>
                <form (ngSubmit)="saveRestock()" class="flex flex-col gap-4">
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Location <span class="text-rose-500">*</span></span>
                        <select required [(ngModel)]="restockLocationId" name="loc" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition">
                            <option value="" disabled>Select branch / warehouse</option>
                            <option *ngFor="let l of locations()" [value]="l.id">{{ l.name }} ({{ l.type }})</option>
                        </select></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Quantity (+/-) <span class="text-rose-500">*</span></span><input required type="number" [(ngModel)]="restockQty" name="qty" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <p class="text-[11px] text-muted-color -mt-2">Positive = receive delivery · Negative = correction</p>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Note (optional)</span><input [(ngModel)]="restockNote" name="note" placeholder="e.g. Supplier delivery #1042" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <div class="flex justify-end gap-3 mt-1">
                        <button type="button" class="px-5 py-2.5 rounded-xl border-2 border-surface font-semibold text-sm hover:bg-surface-100 dark:hover:bg-surface-800 transition" (click)="restockOpen.set(false)">Cancel</button>
                        <button type="submit" class="px-6 py-2.5 rounded-xl bg-primary text-primary-contrast font-bold text-sm hover:opacity-90 transition">Apply</button>
                    </div>
                </form>
            </div>
        </div>
    `
})
export class InventoryComponent implements OnInit, OnDestroy {
    private catalog = inject(CatalogService);
    private discountsService = inject(DiscountsService);
    private locationsService = inject(LocationsService);
    private auth = inject(AuthStore);
    private notify = inject(NotifyService);
    private layout = inject(LayoutService);

    constructor() {
        // Dim the sidebar whenever any inventory modal is open (see styles.scss .layout-modal-open).
        effect(() => {
            this.layout.setAppModalOpen(this.formOpen() || this.restockOpen() || this.categoriesOpen());
        });
    }

    products = signal<ApiProduct[]>([]);
    categories = signal<ApiCategory[]>([]);
    discounts = signal<ApiDiscount[]>([]);
    cat = signal<string | null>(null);
    search = '';
    private searchTerm = signal('');
    lowOnly = signal(false);
    page = signal(1);
    pageSize = 15;
    busy = signal(false);

    formOpen = signal(false);
    editingId: string | null = null;
    form: ProductInput = this.emptyForm();

    locations = signal<AuthBranch[]>([]);
    restockOpen = signal(false);
    restockProduct: ApiProduct | null = null;
    restockQty = 0;
    restockNote = '';
    restockLocationId = '';

    /** Only PRODUCT-scope discounts can attach to a product (BILL discounts apply at checkout). */
    productDiscounts = computed(() => this.discounts().filter((d) => d.scope === 'PRODUCT'));

    categoriesOpen = signal(false);
    newCategoryName = '';
    catBusy = signal(false);

    money = (n: number) => formatMoney(n);

    filtered = computed(() => {
        const c = this.cat();
        const term = this.searchTerm().toLowerCase().trim();
        const low = this.lowOnly();
        return this.products()
            .filter((p) => (c ? p.categoryId === c : true))
            .filter((p) => (term ? p.name.toLowerCase().includes(term) || p.sku.toLowerCase().includes(term) : true))
            .filter((p) => (low ? p.stockQty <= p.lowStockThreshold : true));
    });

    onSearch(): void {
        this.searchTerm.set(this.search);
        this.page.set(1);
    }
    paged = computed(() => {
        const start = (this.page() - 1) * this.pageSize;
        return this.filtered().slice(start, start + this.pageSize);
    });

    ngOnInit(): void {
        this.load();
    }

    ngOnDestroy(): void {
        this.layout.setAppModalOpen(false);
    }

    private emptyForm(): ProductInput {
        return { sku: '', name: '', price: 0, taxRate: 0, costPrice: null, lowStockThreshold: 0, categoryId: null, discountId: null };
    }

    async load(): Promise<void> {
        try {
            const [p, c, d, locs] = await Promise.all([
                this.catalog.listProducts(),
                this.catalog.listCategories(),
                this.discountsService.listDiscounts(),
                this.locationsService.listLocations().catch(() => [])
            ]);
            this.products.set(p ?? []);
            this.categories.set(c ?? []);
            this.discounts.set(d ?? []);
            this.locations.set(locs ?? []);
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        }
    }

    openForm(p?: ApiProduct): void {
        if (p) {
            this.editingId = p.id;
            this.form = {
                sku: p.sku, name: p.name, price: +p.price, taxRate: +p.taxRate,
                costPrice: p.costPrice != null ? +p.costPrice : null, lowStockThreshold: p.lowStockThreshold,
                categoryId: p.categoryId, discountId: p.discountId
            };
        } else {
            this.editingId = null;
            this.form = this.emptyForm();
        }
        this.formOpen.set(true);
    }

    async save(): Promise<void> {
        this.busy.set(true);
        try {
            if (this.editingId) await this.catalog.updateProduct(this.editingId, this.form);
            else await this.catalog.createProduct(this.form);
            await this.catalog.pullCatalog();
            this.notify.success('Product saved');
            this.formOpen.set(false);
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.busy.set(false);
        }
    }

    openCategories(): void {
        this.newCategoryName = '';
        this.categoriesOpen.set(true);
    }

    async addCategory(): Promise<void> {
        const name = this.newCategoryName.trim();
        if (!name) return;
        this.catBusy.set(true);
        try {
            await this.catalog.createCategory(name);
            await this.catalog.pullCatalog();
            this.newCategoryName = '';
            this.notify.success('Category added');
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.catBusy.set(false);
        }
    }

    async removeCategory(c: ApiCategory): Promise<void> {
        this.catBusy.set(true);
        try {
            await this.catalog.deleteCategory(c.id);
            await this.catalog.pullCatalog();
            if (this.cat() === c.id) this.cat.set(null);
            this.notify.success('Category deleted');
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.catBusy.set(false);
        }
    }

    openRestock(p: ApiProduct): void {
        this.restockProduct = p;
        this.restockQty = 0;
        this.restockNote = '';
        // Default to the user's current branch when known, else the first location.
        this.restockLocationId = this.auth.branch()?.id ?? this.locations()[0]?.id ?? '';
        this.restockOpen.set(true);
    }

    async saveRestock(): Promise<void> {
        if (!this.restockProduct) return;
        if (!this.restockLocationId) {
            this.notify.warning('Select a branch / warehouse');
            return;
        }
        if (!Number(this.restockQty)) {
            this.notify.warning('Enter a non-zero quantity');
            return;
        }
        try {
            // Per-location stock movement (updates BranchStock + product total + inventory log).
            await this.locationsService.addStock(this.restockLocationId, {
                productId: this.restockProduct.id,
                changeQty: Number(this.restockQty),
                note: this.restockNote || undefined
            });
            await this.catalog.pullCatalog();
            this.notify.success('Stock adjusted');
            this.restockOpen.set(false);
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        }
    }
}
