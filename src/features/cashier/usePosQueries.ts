import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { memberKeys } from '@/features/members/useMembers';
import { productKeys } from '@/features/products/useProducts';
import { dashboardKeys, reportKeys } from '@/features/reports/useReports';
import { transactionKeys } from '@/features/transactions/useTransactions';
import type { TypedSupabaseClient } from '@/lib/supabase';
import {
  createSale,
  searchActiveMembers,
  type CreateSaleInput,
} from '@/services/checkoutService';
import { listProducts, type ProductListParams } from '@/services/productService';

export const posKeys = {
  all: ['pos'] as const,
  catalog: (params: ProductListParams) => [...posKeys.all, 'catalog', params] as const,
  activeMembers: (search: string) => [...posKeys.all, 'active-members', search] as const,
};

export function usePosCatalogQuery(params: ProductListParams, client?: TypedSupabaseClient) {
  return useQuery({
    queryKey: posKeys.catalog(params),
    queryFn: () => listProducts(params, client),
    placeholderData: keepPreviousData,
  });
}

export function usePosActiveMembersQuery(
  search: string,
  enabled = true,
  client?: TypedSupabaseClient,
) {
  return useQuery({
    queryKey: posKeys.activeMembers(search),
    queryFn: () => searchActiveMembers(search, client),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useCreateSaleMutation(client?: TypedSupabaseClient) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateSaleInput) => createSale(input, client),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: posKeys.all }),
        queryClient.invalidateQueries({ queryKey: productKeys.all }),
        queryClient.invalidateQueries({ queryKey: memberKeys.all }),
        queryClient.invalidateQueries({ queryKey: transactionKeys.all }),
        queryClient.invalidateQueries({ queryKey: reportKeys.all }),
        queryClient.invalidateQueries({ queryKey: dashboardKeys.all }),
      ]);
    },
  });
}
