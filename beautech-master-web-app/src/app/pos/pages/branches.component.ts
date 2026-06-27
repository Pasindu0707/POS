/** Branches/locations CRUD (FRONTEND_DOCUMENTATION.md §2.3 Branches). */
import { Component, OnDestroy, OnInit, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LayoutService } from '@/layout/service/layout.service';
import { LocationsService, LocationInput } from '../services/locations.service';
import { NotifyService } from '../core/notify.service';
import { apiErrorMessage } from '../core/api';
import type { AuthBranch } from '../core/types';

@Component({
    selector: 'pos-branches',
    standalone: true,
    host: { class: 'flex flex-col flex-1 min-h-0 h-full w-full' },
    imports: [CommonModule, FormsModule],
    template: `
        <div class="flex flex-col flex-1 min-h-0 h-full w-full">
            <div class="flex-1 min-h-0 w-full bg-surface-0 dark:bg-surface-950 p-6 overflow-auto flex flex-col gap-4">

                <!-- Page header -->
                <div class="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                        <h1 class="text-xl font-bold tracking-tight">Branches &amp; Warehouses</h1>
                        <p class="text-sm text-muted-color mt-0.5">Manage your store locations and stock holding points.</p>
                    </div>
                    <button type="button" class="px-4 py-2.5 rounded-xl bg-primary text-primary-contrast text-sm font-bold hover:opacity-90 active:scale-95 transition shadow-md" (click)="openNew()"><i class="pi pi-plus mr-1.5"></i>Add Location</button>
                </div>

                <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 overflow-auto shadow-sm">
                    <table class="w-full text-sm">
                        <thead><tr class="text-left text-muted-color border-b-2 border-surface"><th class="py-2.5 font-semibold">Name</th><th class="font-semibold">Type</th><th class="font-semibold">Address</th><th class="text-right font-semibold">Actions</th></tr></thead>
                        <tbody>
                            <tr *ngFor="let l of locations()" class="border-b border-surface/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition">
                                <td class="py-3 font-medium">{{ l.name }}</td>
                                <td><span class="text-[11px] px-2.5 py-1 rounded-full bg-surface-200 dark:bg-surface-700 font-medium">{{ l.type }}</span></td>
                                <td>{{ l.address || '—' }}</td>
                                <td class="text-right whitespace-nowrap"><button type="button" class="px-3 py-1.5 rounded-lg border border-surface text-primary text-xs font-medium mr-2 hover:bg-primary/10 transition" (click)="edit(l)">Edit</button><button type="button" class="px-3 py-1.5 rounded-lg border border-surface text-rose-500 text-xs font-medium hover:bg-rose-500/10 transition" (click)="remove(l)">Delete</button></td>
                            </tr>
                            <tr *ngIf="loading()"><td colspan="4" class="text-center text-muted-color py-8"><i class="pi pi-spin pi-spinner mr-2"></i>Loading locations…</td></tr>
                            <tr *ngIf="!loading() && !locations().length"><td colspan="4" class="text-center text-muted-color py-8">No locations yet</td></tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>

        <!-- Location form modal -->
        <div *ngIf="formOpen()" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" (click)="reset()">
            <div class="rounded-2xl bg-surface-0 dark:bg-surface-900 border-2 border-surface shadow-2xl p-6 w-full max-w-md" (click)="$event.stopPropagation()">
                <h3 class="font-bold text-lg mb-5">{{ editingId ? 'Edit' : 'New' }} Location</h3>
                <form (ngSubmit)="save()" class="flex flex-col gap-4">
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Name <span class="text-rose-500">*</span></span><input required [(ngModel)]="form.name" name="name" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Type</span><select [(ngModel)]="form.type" name="type" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition"><option value="BRANCH">Branch</option><option value="WAREHOUSE">Warehouse</option></select></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Address</span><input [(ngModel)]="form.address" name="address" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 focus:border-primary focus:outline-none transition" /></label>
                    <div class="flex justify-end gap-3 mt-1">
                        <button type="button" class="px-5 py-2.5 rounded-xl border-2 border-surface font-semibold text-sm hover:bg-surface-100 dark:hover:bg-surface-800 transition" (click)="reset()">Cancel</button>
                        <button type="submit" class="px-6 py-2.5 rounded-xl bg-primary text-primary-contrast font-bold text-sm hover:opacity-90 transition disabled:opacity-50" [disabled]="busy()">{{ busy() ? 'Saving…' : 'Save' }}</button>
                    </div>
                </form>
            </div>
        </div>
    `
})
export class BranchesComponent implements OnInit, OnDestroy {
    private service = inject(LocationsService);
    private notify = inject(NotifyService);
    private layout = inject(LayoutService);

    locations = signal<AuthBranch[]>([]);
    editingId: string | null = null;
    busy = signal(false);
    loading = signal(false);
    formOpen = signal(false);
    form: LocationInput = { name: '', type: 'BRANCH', address: '' };

    constructor() {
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

    async load(): Promise<void> {
        this.loading.set(true);
        try {
            this.locations.set(await this.service.listLocations());
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.loading.set(false);
        }
    }

    /** Open the modal with a fresh, empty form for a new location. */
    openNew(): void {
        this.editingId = null;
        this.form = { name: '', type: 'BRANCH', address: '' };
        this.formOpen.set(true);
    }

    edit(l: AuthBranch): void {
        this.editingId = l.id;
        this.form = { name: l.name, type: l.type, address: l.address ?? '' };
        this.formOpen.set(true);
    }

    reset(): void {
        this.editingId = null;
        this.form = { name: '', type: 'BRANCH', address: '' };
        this.formOpen.set(false);
    }

    async save(): Promise<void> {
        this.busy.set(true);
        try {
            if (this.editingId) await this.service.updateLocation(this.editingId, this.form);
            else await this.service.createLocation(this.form);
            this.notify.success('Location saved');
            this.reset();
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.busy.set(false);
        }
    }

    async remove(l: AuthBranch): Promise<void> {
        if (!(await this.notify.confirm(`Delete ${l.name}?`, 'Delete location'))) return;
        try {
            await this.service.deleteLocation(l.id);
            this.notify.success('Location deleted');
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        }
    }
}
