/** Sales service: online checkout + transaction queries (FRONTEND_DOCUMENTATION.md §7.1). */
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../core/api';
import type { CheckoutPayload, ServerTransaction } from '../core/types';

export interface PagedResult<T> {
    rows: T[];
    total: number;
}

@Injectable({ providedIn: 'root' })
export class SalesService {
    private http = inject(HttpClient);

    checkoutOnline(payload: CheckoutPayload): Promise<ServerTransaction> {
        return firstValueFrom(this.http.post<ServerTransaction>(`${API_BASE}/sales/checkout`, payload));
    }

    /** Recent settled transactions. The backend returns a plain array (newest first). */
    listTransactions(take = 200): Promise<ServerTransaction[]> {
        return firstValueFrom(
            this.http.get<ServerTransaction[]>(`${API_BASE}/sales/transactions`, { params: { take: String(take) } })
        );
    }

    getTransaction(id: string): Promise<ServerTransaction> {
        return firstValueFrom(this.http.get<ServerTransaction>(`${API_BASE}/sales/transactions/${id}`));
    }

    updateTransactionCustomer(id: string, customerId: string | null): Promise<ServerTransaction> {
        return firstValueFrom(
            this.http.patch<ServerTransaction>(`${API_BASE}/sales/transactions/${id}`, { customerId })
        );
    }

    voidTransaction(id: string, reason: string): Promise<unknown> {
        return firstValueFrom(this.http.post(`${API_BASE}/sales/transactions/${id}/void`, { reason }));
    }

    refundTransaction(id: string, body: { reason: string; items: { lineItemId: string; qty: number }[] }): Promise<unknown> {
        return firstValueFrom(this.http.post(`${API_BASE}/sales/transactions/${id}/refund`, body));
    }

    /** Destructive correction of a settled bill: each item carries the NEW quantity (0 removes). */
    amendTransaction(id: string, body: { reason: string; items: { lineItemId: string; qty: number }[] }): Promise<unknown> {
        return firstValueFrom(this.http.patch(`${API_BASE}/sales/transactions/${id}/amend`, body));
    }
}
