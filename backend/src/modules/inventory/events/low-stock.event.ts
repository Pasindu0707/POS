export const LOW_STOCK_EVENT = 'inventory.low-stock';

export class LowStockEvent {
  constructor(
    public readonly tenantId: string,
    public readonly productId: string,
    public readonly sku: string,
    public readonly name: string,
    public readonly currentStock: number,
    public readonly threshold: number,
  ) {}
}
