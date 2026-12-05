import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { transactionKeys } from '@/features/transactions/useTransactions';
import type { TypedSupabaseClient } from '@/lib/supabase';
import {
  createManagedUser,
  deleteManagedUser,
  listUsers,
  updateManagedUser,
  type CreateUserFormInput,
  type EditUserFormInput,
  type UserListParams,
} from '@/services/userService';

export const userKeys = {
  all: ['users'] as const,
  lists: () => [...userKeys.all, 'list'] as const,
  list: (params: UserListParams) => [...userKeys.lists(), params] as const,
};

export function useUsersQuery(params: UserListParams, client?: TypedSupabaseClient) {
  return useQuery({
    queryKey: userKeys.list(params),
    queryFn: () => listUsers(params, client),
    placeholderData: keepPreviousData,
  });
}

export function useCreateUserMutation(client?: TypedSupabaseClient) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateUserFormInput) => createManagedUser(input, client),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: userKeys.all }),
        queryClient.invalidateQueries({ queryKey: transactionKeys.cashierOptions() }),
      ]);
    },
  });
}

export function useUpdateUserMutation(client?: TypedSupabaseClient) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, input }: { userId: string; input: EditUserFormInput }) =>
      updateManagedUser(userId, input, client),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: userKeys.all }),
        queryClient.invalidateQueries({ queryKey: transactionKeys.cashierOptions() }),
      ]);
    },
  });
}

export function useDeleteUserMutation(client?: TypedSupabaseClient) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => deleteManagedUser(userId, client),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: userKeys.all }),
        queryClient.invalidateQueries({ queryKey: transactionKeys.cashierOptions() }),
      ]);
    },
  });
}
