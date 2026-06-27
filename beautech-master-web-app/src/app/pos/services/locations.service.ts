/** Locations + stock transfers (FRONTEND_DOCUMENTATION.md §7.1). */
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../core/api';
import type { AuthBranch, LocationStock, LocationType, StockTransfer } from '../core/types';
import type { PagedResult } from './sales.service';

export interface LocationInput {
    name: string;
    type: LocationType;
    address?: string | null;
}

export interface AddStockInput {
    productId: string;
    changeQty: number;
    note?: string;
}

export interface TransferInput {
    fromLocationId: string;
    toLocationId: string;
    items: { productId: string; qty: number }[];
}

/** Raw shape returned by the backend (Prisma includes). */
interface ApiStockTransfer {
    id: string;
    fromLocationId: string;
    toLocationId: string;
    createdAt: string;
    fromLocation?: { name: string };
    toLocation?: { name: string };
    items: { productId: string; qty: number; product?: { name: string; sku: string } }[];
}

function mapTransfer(t: ApiStockTransfer): StockTransfer {
    return {
        id: t.id,
        sourceLocationId: t.fromLocationId,
        sourceLocationName: t.fromLocation?.name ?? '—',
        destinationLocationId: t.toLocationId,
        destinationLocationName: t.toLocation?.name ?? '—',
        createdAt: t.createdAt,
        items: (t.items ?? []).map((i) => ({ productId: i.productId, name: i.product?.name ?? '', qty: i.qty }))
    };
}

@Injectable({ providedIn: 'root' })
export class LocationsService {
    private http = inject(HttpClient);

    listLocations(): Promise<AuthBranch[]> {
        return firstValueFrom(this.http.get<AuthBranch[]>(`${API_BASE}/locations`));
    }

    createLocation(data: LocationInput): Promise<AuthBranch> {
        return firstValueFrom(this.http.post<AuthBranch>(`${API_BASE}/locations`, data));
    }

    updateLocation(id: string, data: Partial<LocationInput>): Promise<AuthBranch> {
        return firstValueFrom(this.http.patch<AuthBranch>(`${API_BASE}/locations/${id}`, data));
    }

    deleteLocation(id: string): Promise<unknown> {
        return firstValueFrom(this.http.delete(`${API_BASE}/locations/${id}`));
    }

    getLocationStock(id: string): Promise<LocationStock[]> {
        return firstValueFrom(this.http.get<LocationStock[]>(`${API_BASE}/locations/${id}/stock`));
    }

    addStock(locationId: string, data: AddStockInput): Promise<unknown> {
        return firstValueFrom(this.http.post(`${API_BASE}/locations/${locationId}/stock`, data));
    }

    async listTransfers(params: Record<string, string | number> = {}): Promise<PagedResult<StockTransfer>> {
        // Backend returns a plain array (?take=N); page/pageSize are honoured client-side.
        const take = Number(params['pageSize'] ?? params['take'] ?? 100);
        const rows = await firstValueFrom(
            this.http.get<ApiStockTransfer[]>(`${API_BASE}/locations/transfers/history`, { params: { take: String(take) } })
        );
        const mapped = (rows ?? []).map(mapTransfer);
        return { rows: mapped, total: mapped.length };
    }

    async createTransfer(data: TransferInput): Promise<StockTransfer> {
        const t = await firstValueFrom(this.http.post<ApiStockTransfer>(`${API_BASE}/locations/transfers`, data));
        return mapTransfer(t);
    }
}
