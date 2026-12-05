import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createCategory,
  deleteCategory,
  listAllCategoryOptions,
  listCategories,
  updateCategory,
  type CategoryFormInput,
  type CategoryListParams,
} from '@/services/categoryService';
import type { TypedSupabaseClient } from '@/lib/supabase';

export const categoryKeys = {
  all: ['categories'] as const,
  lists: () => [...categoryKeys.all, 'list'] as const,
  list: (params: CategoryListParams) => [...categoryKeys.lists(), params] as const,
  options: () => [...categoryKeys.all, 'options'] as const,
};

export function useCategoriesQuery(params: CategoryListParams, client?: TypedSupabaseClient) {
  return useQuery({
    queryKey: categoryKeys.list(params),
    queryFn: () => listCategories(params, client),
    placeholderData: keepPreviousData,
  });
}

export function useCategoryOptionsQuery(client?: TypedSupabaseClient) {
  return useQuery({
    queryKey: categoryKeys.options(),
    queryFn: () => listAllCategoryOptions(client),
  });
}

export function useCreateCategoryMutation(client?: TypedSupabaseClient) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CategoryFormInput) => createCategory(input, client),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: categoryKeys.all });
    },
  });
}

export function useUpdateCategoryMutation(client?: TypedSupabaseClient) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: number; input: CategoryFormInput }) =>
      updateCategory(id, input, client),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: categoryKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['products'] }),
      ]);
    },
  });
}

export function useDeleteCategoryMutation(client?: TypedSupabaseClient) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteCategory(id, client),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: categoryKeys.all });
    },
  });
}
