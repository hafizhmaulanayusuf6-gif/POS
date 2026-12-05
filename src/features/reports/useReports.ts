import { useQuery } from '@tanstack/react-query';
import type { JakartaDateRange } from '@/lib/dateRange';
import type { TypedSupabaseClient } from '@/lib/supabase';
import {
  fetchDashboardSummary,
  fetchMemberReport,
  fetchProductReport,
  fetchSalesReport,
  type MemberReportParams,
  type ProductReportParams,
} from '@/services/reportService';

export const reportKeys = {
  all: ['reports'] as const,
  sales: (startDate: string, endDate: string) =>
    [...reportKeys.all, 'sales', { startDate, endDate }] as const,
  products: (params: ProductReportParams) => [...reportKeys.all, 'products', params] as const,
  members: (params: MemberReportParams) =>
    [
      ...reportKeys.all,
      'members',
      {
        search: params.search ?? '',
        status: params.status ?? 'all',
        startDate: params.range.startDate,
        endDate: params.range.endDate,
      },
    ] as const,
};

export const dashboardKeys = {
  all: ['dashboard'] as const,
  summary: () => [...dashboardKeys.all, 'summary'] as const,
};

export function useSalesReportQuery(range: JakartaDateRange, client?: TypedSupabaseClient) {
  return useQuery({
    queryKey: reportKeys.sales(range.startDate, range.endDate),
    queryFn: () => fetchSalesReport(range, client),
  });
}

export function useProductReportQuery(
  params: ProductReportParams,
  client?: TypedSupabaseClient,
) {
  return useQuery({
    queryKey: reportKeys.products(params),
    queryFn: () => fetchProductReport(params, client),
  });
}

export function useMemberReportQuery(params: MemberReportParams, client?: TypedSupabaseClient) {
  return useQuery({
    queryKey: reportKeys.members(params),
    queryFn: () => fetchMemberReport(params, client),
  });
}

export function useDashboardSummaryQuery(client?: TypedSupabaseClient) {
  return useQuery({
    queryKey: dashboardKeys.summary(),
    queryFn: () => fetchDashboardSummary(client),
  });
}
