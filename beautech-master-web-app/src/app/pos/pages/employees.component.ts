/** Employees + shifts (FRONTEND_DOCUMENTATION.md §2.3 Employees). */
import { Component, OnDestroy, OnInit, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { LayoutService } from '@/layout/service/layout.service';
import { EmployeesService, EmployeeInput } from '../services/employees.service';
import { LocationsService } from '../services/locations.service';
import { AuthStore } from '../stores/auth.store';
import { formatMoney } from '../core/money';
import { NotifyService } from '../core/notify.service';
import { apiErrorMessage } from '../core/api';
import type { AuthBranch, Employee, Role, Shift } from '../core/types';

@Component({
    selector: 'pos-employees',
    standalone: true,
    host: { class: 'flex flex-col flex-1 min-h-0 h-full w-full' },
    imports: [CommonModule, FormsModule],
    template: `
        <div class="flex flex-col flex-1 min-h-0 h-full w-full">
            <div class="flex-1 min-h-0 w-full bg-surface-0 dark:bg-surface-950 p-6 overflow-auto flex flex-col gap-4">

                <!-- Page header -->
                <div class="flex items-start justify-between gap-3 flex-wrap">
                    <div>
                        <h1 class="text-xl font-bold tracking-tight">Employees</h1>
                        <p class="text-sm text-muted-color mt-0.5">Manage staff, roles, and view shift history.</p>
                    </div>
                    <button type="button" class="px-4 py-2.5 rounded-xl bg-primary text-primary-contrast text-sm font-bold hover:opacity-90 active:scale-95 transition shadow-md" (click)="openNew()"><i class="pi pi-plus mr-1.5"></i>Add Employee</button>
                </div>

                <!-- Shift status -->
                <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 flex items-center justify-between flex-wrap gap-3 shadow-sm">
                    <div>
                        <h2 class="font-bold text-base">My Shift</h2>
                        <p class="text-sm text-muted-color">{{ auth.user()?.fullName }} · {{ auth.user()?.role }}</p>
                    </div>
                    <span class="text-sm px-4 py-2 rounded-full font-medium" [class.bg-emerald-100]="auth.onShift()" [class.text-emerald-700]="auth.onShift()" [class.bg-surface-200]="!auth.onShift()">
                        <i class="pi" [class.pi-clock]="auth.onShift()" [class.pi-check]="!auth.onShift()"></i>
                        {{ auth.onShift() ? 'Clocked in — use “Clock out” in the top bar' : 'Clocked out' }}
                    </span>
                </div>

                <!-- Staff -->
                <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 overflow-auto shadow-sm">
                    <h3 class="font-bold mb-4 text-base">Staff</h3>
                    <table class="w-full text-sm">
                        <thead><tr class="text-left text-muted-color border-b-2 border-surface"><th class="py-2.5 font-semibold">Name</th><th class="font-semibold">Email</th><th class="font-semibold">Role</th><th class="font-semibold">Branch</th></tr></thead>
                        <tbody>
                            <tr *ngFor="let e of employees()" class="border-b border-surface/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition">
                                <td class="py-3 font-medium">{{ e.fullName }}</td>
                                <td>{{ e.email }}</td>
                                <td>
                                    <select *ngIf="isOwner" [ngModel]="e.role" (ngModelChange)="changeRole(e, $event)" class="px-2.5 py-1.5 rounded-lg border-2 border-surface bg-surface-0 dark:bg-surface-800 text-xs focus:border-primary focus:outline-none transition">
                                        <option value="OWNER">OWNER</option><option value="MANAGER">MANAGER</option><option value="CASHIER">CASHIER</option></select>
                                    <span *ngIf="!isOwner" class="text-[11px] px-2.5 py-1 rounded-full bg-surface-200 dark:bg-surface-700 font-medium">{{ e.role }}</span>
                                </td>
                                <td>{{ e.branchName || '—' }}</td>
                            </tr>
                            <tr *ngIf="loading()"><td colspan="4" class="text-center text-muted-color py-8"><i class="pi pi-spin pi-spinner mr-2"></i>Loading staff…</td></tr>
                            <tr *ngIf="!loading() && !employees().length"><td colspan="4" class="text-center text-muted-color py-8">No staff yet</td></tr>
                        </tbody>
                    </table>
                </div>

                <!-- Shifts -->
                <div class="rounded-2xl border-2 border-surface bg-surface-50 dark:bg-surface-900 p-5 overflow-auto shadow-sm">
                    <h3 class="font-bold mb-4 text-base">Shift History</h3>
                    <table class="w-full text-sm">
                        <thead><tr class="text-left text-muted-color border-b-2 border-surface"><th class="py-2.5 font-semibold">Employee</th><th class="font-semibold">Clock in</th><th class="font-semibold">Clock out</th><th class="text-right font-semibold">Sales</th><th class="text-right font-semibold">Txns</th></tr></thead>
                        <tbody>
                            <tr *ngFor="let s of shifts()" class="border-b border-surface/50 hover:bg-surface-100 dark:hover:bg-surface-800 transition">
                                <td class="py-3">{{ s.employeeName }}</td>
                                <td>{{ s.clockIn | date: 'short' }}</td>
                                <td>{{ s.clockOut ? (s.clockOut | date: 'short') : '—' }}</td>
                                <td class="text-right font-semibold">{{ money(s.salesTotal || 0) }}</td>
                                <td class="text-right">{{ s.transactionCount || 0 }}</td>
                            </tr>
                            <tr *ngIf="!shifts().length"><td colspan="5" class="text-center text-muted-color py-8">No shifts yet</td></tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>

        <!-- Add employee modal -->
        <div *ngIf="formOpen()" class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4" (click)="formOpen.set(false)">
            <div class="rounded-2xl bg-surface-0 dark:bg-surface-900 border-2 border-surface shadow-2xl p-6 w-full max-w-md" (click)="$event.stopPropagation()">
                <h3 class="font-bold text-lg mb-5">Add Employee</h3>
                <form (ngSubmit)="create()" class="flex flex-col gap-4">
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Full name <span class="text-rose-500">*</span></span>
                        <input required [(ngModel)]="form.fullName" name="fullName" placeholder="Full name" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 text-sm focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Email <span class="text-rose-500">*</span></span>
                        <input required type="email" [(ngModel)]="form.email" name="email" placeholder="Email" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 text-sm focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Password <span class="text-rose-500">*</span></span>
                        <input required minlength="8" type="password" [(ngModel)]="form.password" name="password" placeholder="Password" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 text-sm focus:border-primary focus:outline-none transition" /></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Role</span>
                        <select [(ngModel)]="form.role" name="role" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 text-sm focus:border-primary focus:outline-none transition"><option value="CASHIER">Cashier</option><option value="MANAGER">Manager</option><option value="OWNER">Owner</option></select></label>
                    <label class="flex flex-col gap-1.5 text-sm"><span class="text-xs font-semibold uppercase tracking-wider text-muted-color">Branch</span>
                        <select [(ngModel)]="form.branchId" name="branch" class="px-4 py-2.5 rounded-xl border-2 border-surface bg-surface-50 dark:bg-surface-800 text-sm focus:border-primary focus:outline-none transition"><option [ngValue]="null">No branch</option><option *ngFor="let b of branches()" [ngValue]="b.id">{{ b.name }}</option></select></label>
                    <div class="flex justify-end gap-3 mt-1">
                        <button type="button" class="px-5 py-2.5 rounded-xl border-2 border-surface font-semibold text-sm hover:bg-surface-100 dark:hover:bg-surface-800 transition" (click)="formOpen.set(false)">Cancel</button>
                        <button type="submit" class="px-6 py-2.5 rounded-xl bg-primary text-primary-contrast font-bold text-sm hover:opacity-90 transition disabled:opacity-50" [disabled]="busy()">{{ busy() ? 'Adding…' : 'Add' }}</button>
                    </div>
                </form>
            </div>
        </div>
    `
})
export class EmployeesComponent implements OnInit, OnDestroy {
    private service = inject(EmployeesService);
    private locations = inject(LocationsService);
    auth = inject(AuthStore);
    private notify = inject(NotifyService);
    private layout = inject(LayoutService);

    employees = signal<Employee[]>([]);
    branches = signal<AuthBranch[]>([]);
    shifts = signal<Shift[]>([]);
    busy = signal(false);
    loading = signal(false);
    formOpen = signal(false);
    form: EmployeeInput = { fullName: '', email: '', password: '', role: 'CASHIER', branchId: null };

    money = (n: number) => formatMoney(n);
    get isOwner(): boolean {
        return this.auth.role() === 'OWNER';
    }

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

    /** Open the modal with a fresh form to add a new employee. */
    openNew(): void {
        this.form = { fullName: '', email: '', password: '', role: 'CASHIER', branchId: null };
        this.formOpen.set(true);
    }

    async load(): Promise<void> {
        this.loading.set(true);
        try {
            const [emps, brs, shf] = await Promise.all([
                this.service.listEmployees(),
                this.locations.listLocations().catch(() => []),
                this.service.listShifts().catch(() => [])
            ]);
            this.employees.set(emps ?? []);
            this.branches.set(brs ?? []);
            this.shifts.set(shf ?? []);
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.loading.set(false);
        }
    }

    async changeRole(e: Employee, role: Role): Promise<void> {
        try {
            await this.service.updateEmployee(e.id, { role });
            this.notify.success(`${e.fullName} is now ${role}`);
            this.load();
        } catch (err) {
            this.notify.error(apiErrorMessage(err));
        }
    }

    async create(): Promise<void> {
        this.busy.set(true);
        try {
            await this.service.createEmployee(this.form);
            this.notify.success('Employee added');
            this.form = { fullName: '', email: '', password: '', role: 'CASHIER', branchId: null };
            this.formOpen.set(false);
            this.load();
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.busy.set(false);
        }
    }
}
