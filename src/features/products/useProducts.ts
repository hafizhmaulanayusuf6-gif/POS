import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { categoryKeys } from '@/features/categories/useCategories';
import type { TypedSupabaseClient } from '@/lib/supabase';
import {
  createProduct,
  deleteProduct,
  listProducts,
  updateProduct,
  type ProductCreateInput,
  type ProductListParams,
  type ProductRow,
  type ProductUpdateInput,
} from '@/services/productService';
import { adjustProductStock, type AdjustStockInput } from '@/services/stockService';

export const productKeys = {
  all: ['products'] as const,
  lists: () => [...productKeys.all, 'list'] as const,
  list: (params: ProductListParams) => [...productKeys.lists(), params] as const,
};

export function useProductsQuery(params: ProductListParams, client?: TypedSupabaseClient) {
  return useQuery({
    queryKey: productKeys.list(params),
    queryFn: () => listProducts(params, client),
    placeholderData: keepPreviousData,
  });
}

export function useCreateProductMutation(client?: TypedSupabaseClient) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      input,
      imageFile,
    }: {
      input: ProductCreateInput;
      imageFile?: File | null;
    }) => createProduct(input, { imageFile }, client),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: productKeys.all }),
        queryClient.invalidateQueries({ queryKey: categoryKeys.all }),
      ]);
    },
  });
}

export function useUpdateProductMutation(client?: TypedSupabaseClient) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      input,
      currentImagePath,
      imageFile,
      removeImage,
    }: {
      id: number;
      input: ProductUpdateInput;
      currentImagePath: string | null;
      imageFile?: File | null;
      removeImage?: boolean;
    }) =>
      updateProduct(
        id,
        input,
        { currentImagePath, imageFile, removeImage },
        client,
      ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: productKeys.all }),
        queryClient.invalidateQueries({ queryKey: categoryKeys.all }),
      ]);
    },
  });
}

export function useDeleteProductMutation(client?: TypedSupabaseClient) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (product: Pick<ProductRow, 'id' | 'image_path'>) =>
      deleteProduct(product, client),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: productKeys.all }),
        queryClient.invalidateQueries({ queryKey: categoryKeys.all }),
      ]);
    },
  });
}

export function useAdjustProductStockMutation(client?: TypedSupabaseClient) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AdjustStockInput) => adjustProductStock(input, client),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: productKeys.all });
    },
  });
}
