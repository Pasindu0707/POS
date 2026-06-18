import type {
  BranchSalesRow,
  DailySalesReport,
  PaymentMethodRow,
  ShiftSummaryRow,
  StockByLocationRow,
  TaxLiabilityRow,
  TopSkuRow,
} from '../types';
import { api } from './api';

export async function dailySales(date?: string): Promise<DailySalesReport> {
  const { data } = await api.get<DailySalesReport>('/reporting/daily-sales', {
    params: date ? { date } : {},
  });
  return data;
}

export async function shiftSummaries(from?: string, to?: string): Promise<ShiftSummaryRow[]> {
  const { data } = await api.get<ShiftSummaryRow[]>('/reporting/shift-summaries', {
    params: { ...(from && { from }), ...(to && { to }) },
  });
  return data;
}

export async function taxLiabilities(from?: string, to?: string): Promise<TaxLiabilityRow[]> {
  const { data } = await api.get<TaxLiabilityRow[]>('/reporting/tax-liabilities', {
    params: { ...(from && { from }), ...(to && { to }) },
  });
  return data;
}

export async function topSkus(from?: string, to?: string, limit = 10): Promise<TopSkuRow[]> {
  const { data } = await api.get<TopSkuRow[]>('/reporting/top-skus', {
    params: { ...(from && { from }), ...(to && { to }), limit },
  });
  return data;
}

export async function salesByBranch(from?: string, to?: string): Promise<BranchSalesRow[]> {
  const { data } = await api.get<BranchSalesRow[]>('/reporting/sales-by-branch', {
    params: { ...(from && { from }), ...(to && { to }) },
  });
  return data;
}

export async function paymentMethods(from?: string, to?: string): Promise<PaymentMethodRow[]> {
  const { data } = await api.get<PaymentMethodRow[]>('/reporting/payment-methods', {
    params: { ...(from && { from }), ...(to && { to }) },
  });
  return data;
}

export async function stockByLocation(): Promise<StockByLocationRow[]> {
  const { data } = await api.get<StockByLocationRow[]>('/reporting/stock-by-location');
  return data;
}
