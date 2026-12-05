import { useQuery } from '@tanstack/react-query';
import type { JakartaDateRange } from '@/lib/dateRange';
import type { TypedSupabaseClient } from '@/lib/supabase';
import { fetchDashboardSummary, fetchSalesReport } from '@/services/reportService';

export const reportKeys = {
  all: ['reports'] as const,
  sales: (startDate: string, endDate: string) =>
    [...reportKeys.all, 'sales', { startDate, endDate }] as const,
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

export function useDashboardSummaryQuery(client?: TypedSupabaseClient) {
  return useQuery({
    queryKey: dashboardKeys.summary(),
    queryFn: () => fetchDashboardSummary(client),
  });
}
