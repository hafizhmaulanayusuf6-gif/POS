import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TypedSupabaseClient } from '@/lib/supabase';
import {
  createMember,
  deleteMember,
  getMemberOrderSummary,
  listMemberOrders,
  listMembers,
  updateMember,
  type MemberFormInput,
  type MemberListParams,
} from '@/services/memberService';

export const memberKeys = {
  all: ['members'] as const,
  lists: () => [...memberKeys.all, 'list'] as const,
  list: (params: MemberListParams) => [...memberKeys.lists(), params] as const,
  orderSummary: (memberId: number) => [...memberKeys.all, 'order-summary', memberId] as const,
  orders: (memberId: number, page: number, pageSize: number) =>
    [...memberKeys.all, 'orders', memberId, { page, pageSize }] as const,
};

export function useMembersQuery(params: MemberListParams, client?: TypedSupabaseClient) {
  return useQuery({
    queryKey: memberKeys.list(params),
    queryFn: () => listMembers(params, client),
    placeholderData: keepPreviousData,
  });
}

export function useMemberOrderSummaryQuery(
  memberId: number | null,
  client?: TypedSupabaseClient,
) {
  return useQuery({
    queryKey: memberKeys.orderSummary(memberId ?? 0),
    queryFn: () => getMemberOrderSummary(memberId as number, client),
    enabled: Boolean(memberId),
  });
}

export function useMemberOrdersQuery(
  memberId: number | null,
  page: number,
  pageSize = 5,
  client?: TypedSupabaseClient,
) {
  return useQuery({
    queryKey: memberKeys.orders(memberId ?? 0, page, pageSize),
    queryFn: () => listMemberOrders(memberId as number, { page, pageSize }, client),
    enabled: Boolean(memberId),
    placeholderData: keepPreviousData,
  });
}

export function useCreateMemberMutation(client?: TypedSupabaseClient) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: MemberFormInput) => createMember(input, client),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: memberKeys.all });
    },
  });
}

export function useUpdateMemberMutation(client?: TypedSupabaseClient) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: MemberFormInput }) =>
      updateMember(id, input, client),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: memberKeys.all });
    },
  });
}

export function useDeleteMemberMutation(client?: TypedSupabaseClient) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteMember(id, client),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: memberKeys.all });
    },
  });
}
