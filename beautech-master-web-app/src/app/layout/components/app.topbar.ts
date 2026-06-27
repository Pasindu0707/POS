import { Component, ElementRef, OnInit, ViewChild, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { StyleClassModule } from 'primeng/styleclass';
import { LayoutService } from '@/layout/service/layout.service';
import { AppBreadcrumb } from './app.breadcrumb';
import { ButtonModule } from 'primeng/button';
import { Avatar } from 'primeng/avatar';
import { Divider } from 'primeng/divider';
import { DrawerModule } from 'primeng/drawer';
import { AppProfileSidebar } from '@/layout/components/app.profilesidebar';
import { AuthStore } from '@/pos/stores/auth.store';
import { EmployeesService } from '@/pos/services/employees.service';
import { NotifyService } from '@/pos/core/notify.service';
import { apiErrorMessage } from '@/pos/core/api';

@Component({
    selector: '[app-topbar]',
    standalone: true,
    imports: [RouterModule, CommonModule, FormsModule, StyleClassModule, AppBreadcrumb, ButtonModule, Avatar, Divider, DrawerModule, AppProfileSidebar],
    template: `
        <div class="layout-topbar">
            <div class="topbar-start">
                <button #menubutton type="button" class="topbar-menubutton p-link p-trigger" (click)="onMenuButtonClick()">
                    <i class="pi pi-bars"></i>
                </button>

                <p-divider layout="vertical" />
                <nav app-breadcrumb class="topbar-breadcrumb"></nav>
            </div>

            <div class="topbar-end">
                <ul class="topbar-menu">
                    <li *ngIf="auth.onShift()" class="flex items-center gap-2 mr-1">
                        <span class="hidden sm:inline text-xs text-muted-color">
                            <i class="pi pi-clock text-emerald-500"></i> On shift
                        </span>
                        <button type="button" (click)="clockOut()" [disabled]="busy"
                            class="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-medium disabled:opacity-50">
                            Clock out
                        </button>
                    </li>
                    <li class="ml-3">
                        <p-button icon="pi pi-palette" rounded text (onClick)="onConfigButtonClick()" aria-label="Theme"></p-button>
                    </li>
                    <li class="topbar-profile" (click)="onProfileButtonClick()">
                        <p-avatar label="A" class="mr-2" shape="circle" />
                    </li>
                </ul>
            </div>
        </div>
        <p-drawer [(visible)]="showUserSidebar" position="right" [baseZIndex]="10000">
            <app-profilesidebar></app-profilesidebar>
        </p-drawer>
    `
})
export class AppTopbar implements OnInit {
    @ViewChild('menubutton') menuButton!: ElementRef;
    showUserSidebar = false;
    busy = false;

    auth = inject(AuthStore);
    private employees = inject(EmployeesService);
    private notify = inject(NotifyService);

    constructor(public layoutService: LayoutService) {}

    ngOnInit(): void {
        // Hydrate the open shift after a page refresh (login sets it directly).
        if (this.auth.isAuthenticated() && !this.auth.onShift()) {
            this.employees
                .currentShift()
                .then((s) => this.auth.setShift(s ? { id: s.id, clockIn: s.clockIn } : null))
                .catch(() => {});
        }
    }

    async clockOut(): Promise<void> {
        this.busy = true;
        try {
            await this.employees.clockOut();
            this.auth.setShift(null);
            this.notify.success('Clocked out');
        } catch (e) {
            this.notify.error(apiErrorMessage(e));
        } finally {
            this.busy = false;
        }
    }

    onMenuButtonClick() {
        this.layoutService.onMenuToggle();
    }

    onProfileButtonClick() {
        this.showUserSidebar = true;
    }

    onConfigButtonClick() {
        this.layoutService.showConfigSidebar();
    }
}
