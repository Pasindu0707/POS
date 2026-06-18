import { hydrateCatalog } from '../db/pos-database';
import type {
  ApiCategory,
  ApiCustomer,
  ApiProduct,
  CreateProductPayload,
  Discount,
  InventoryLogEntry,
  UpdateProductPayload,
} from '../types';
import { api } from './api';

// ---------- Catalog hydration (server → IndexedDB mirror) ----------

export async function pullCatalog(): Promise<{ products: number; categories: number; customers: number }> {
  const [products, categories, customers, discounts] = await Promise.all([
    api.get<ApiProduct[]>('/inventory/products', { params: { includeInactive: false } }),
    api.get<ApiCategory[]>('/inventory/categories'),
    api.get<ApiCustomer[]>('/customers'),
    api.get<Discount[]>('/discounts'),
  ]);
  await hydrateCatalog(products.data, categories.data, customers.data, discounts.data);
  return {
    products: products.data.length,
    categories: categories.data.length,
    customers: customers.data.length,
  };
}

// ---------- Inventory management (OWNER/MANAGER, online) ----------

export async function listProducts(includeInactive: boolean): Promise<ApiProduct[]> {
  const { data } = await api.get<ApiProduct[]>('/inventory/products', {
    params: { includeInactive },
  });
  return data;
}

export async function createProduct(payload: CreateProductPayload): Promise<ApiProduct> {
  const { data } = await api.post<ApiProduct>('/inventory/products', payload);
  return data;
}

export async function updateProduct(id: string, payload: UpdateProductPayload): Promise<ApiProduct> {
  const { data } = await api.patch<ApiProduct>(`/inventory/products/${id}`, payload);
  return data;
}

export async function deactivateProduct(id: string): Promise<ApiProduct> {
  const { data } = await api.delete<ApiProduct>(`/inventory/products/${id}`);
  return data;
}

export async function adjustStock(
  id: string,
  payload: { changeQty: number; reason: 'RESTOCK' | 'ADJUSTMENT'; note?: string },
): Promise<ApiProduct> {
  const { data } = await api.post<ApiProduct>(`/inventory/products/${id}/adjust-stock`, payload);
  return data;
}

export async function listCategories(): Promise<ApiCategory[]> {
  const { data } = await api.get<ApiCategory[]>('/inventory/categories');
  return data;
}

export async function createCategory(name: string): Promise<ApiCategory> {
  const { data } = await api.post<ApiCategory>('/inventory/categories', { name });
  return data;
}

export async function deleteCategory(id: string): Promise<void> {
  await api.delete(`/inventory/categories/${id}`);
}

export async function listInventoryLogs(productId?: string): Promise<InventoryLogEntry[]> {
  const { data } = await api.get<InventoryLogEntry[]>('/inventory/logs', {
    params: productId ? { productId } : {},
  });
  return data;
}
