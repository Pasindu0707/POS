import type {
  CreateLocationPayload,
  CreateTransferPayload,
  Location,
  LocationStockRow,
  StockTransfer,
  UpdateLocationPayload,
} from '../types';
import { api } from './api';

// ---------- Locations (branches & warehouses) ----------

export async function listLocations(): Promise<Location[]> {
  const { data } = await api.get<Location[]>('/locations');
  return data;
}

export async function createLocation(payload: CreateLocationPayload): Promise<Location> {
  const { data } = await api.post<Location>('/locations', payload);
  return data;
}

export async function updateLocation(id: string, payload: UpdateLocationPayload): Promise<Location> {
  const { data } = await api.patch<Location>(`/locations/${id}`, payload);
  return data;
}

export async function deleteLocation(id: string): Promise<void> {
  await api.delete(`/locations/${id}`);
}

// ---------- Per-location stock ----------

export async function getLocationStock(locationId: string): Promise<LocationStockRow[]> {
  const { data } = await api.get<LocationStockRow[]>(`/locations/${locationId}/stock`);
  return data;
}

export async function addStock(
  locationId: string,
  payload: { productId: string; changeQty: number; note?: string },
): Promise<void> {
  await api.post(`/locations/${locationId}/stock`, payload);
}

// ---------- Transfers ----------

export async function listTransfers(): Promise<StockTransfer[]> {
  const { data } = await api.get<StockTransfer[]>('/locations/transfers/history');
  return data;
}

export async function createTransfer(payload: CreateTransferPayload): Promise<StockTransfer> {
  const { data } = await api.post<StockTransfer>('/locations/transfers', payload);
  return data;
}
