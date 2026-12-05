import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { TypedSupabaseClient } from '@/lib/supabase';
import {
  listCashierFilterOptions,
  listMemberFilterOptions,
  listTransactions,
  type TransactionListParams,
} from '@/services/transactionService';

export const transactionKeys = {
  all: ['transactions'] as const,
  lists: () => [...transactionKeys.all, 'list'] as const,
  list: (params: TransactionListParams) => [...transactionKeys.lists(), params] as const,
  cashierOptions: () => [...transactionKeys.all, 'cashier-options'] as const,
  memberOptions: () => [...transactionKeys.all, 'member-options'] as const,
};

export function useTransactionsQuery(
  params: TransactionListParams,
  client?: TypedSupabaseClient,
) {
  return useQuery({
    queryKey: transactionKeys.list(params),
    queryFn: () => listTransactions(params, client),
    placeholderData: keepPreviousData,
  });
}

export function useCashierFilterOptionsQuery(client?: TypedSupabaseClient) {
  return useQuery({
    queryKey: transactionKeys.cashierOptions(),
    queryFn: () => listCashierFilterOptions(client),
  });
}

export function useMemberFilterOptionsQuery(client?: TypedSupabaseClient) {
  return useQuery({
    queryKey: transactionKeys.memberOptions(),
    queryFn: () => listMemberFilterOptions(client),
  });
}
