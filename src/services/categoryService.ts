import { z } from 'zod';
import { AppError, normalizeSupabaseError } from '@/lib/errors';
import { getSupabaseClient, type TypedSupabaseClient } from '@/lib/supabase';
import type { Database } from '@/types/database.types';

export type CategoryRow = Database['public']['Tables']['categories']['Row'];

export interface CategoryWithProductCount extends CategoryRow {
  productCount: number;
}

export interface CategoryListParams {
  search?: string;
  page?: number;
  pageSize?: number;
}

export interface PaginatedCategories {
  items: CategoryWithProductCount[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export const categoryFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama kategori wajib diisi.')
    .max(255, 'Nama kategori maksimal 255 karakter.'),
});

export type CategoryFormInput = z.infer<typeof categoryFormSchema>;

interface RawCategoryWithCount extends CategoryRow {
  products?: Array<{ count: number }> | null;
}

function mapCategoryError(error: unknown, fallback: string): AppError {
  const errObj = (error ?? {}) as { code?: string };
  if (errObj.code === '23505') {
    return new AppError(
      'CONFLICT',
      'Nama kategori sudah terdaftar. Gunakan nama kategori lain.',
      error,
    );
  }
  if (errObj.code === '23503') {
    return new AppError(
      'CONFLICT',
      'Kategori masih digunakan oleh produk dan tidak dapat dihapus.',
      error,
    );
  }
  return normalizeSupabaseError(error, fallback);
}

export async function listCategories(
  params: CategoryListParams = {},
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<PaginatedCategories> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, params.pageSize ?? 10));
  const search = (params.search ?? '').trim();
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = client
    .from('categories')
    .select('id, name, created_at, updated_at, products(count)', { count: 'exact' })
    .order('name', { ascending: true })
    .range(from, to);

  if (search.length > 0) {
    query = query.ilike('name', `%${search}%`);
  }

  const { data, count, error } = await query;

  if (error) {
    throw mapCategoryError(error, 'Daftar kategori gagal dimuat.');
  }

  const rows = (data ?? []) as unknown as RawCategoryWithCount[];
  const items: CategoryWithProductCount[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    created_at: row.created_at,
    updated_at: row.updated_at,
    productCount: row.products?.[0]?.count ?? 0,
  }));

  return {
    items,
    totalCount: count ?? items.length,
    page,
    pageSize,
  };
}

export async function listAllCategoryOptions(
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<Array<Pick<CategoryRow, 'id' | 'name'>>> {
  const { data, error } = await client
    .from('categories')
    .select('id, name')
    .order('name', { ascending: true });

  if (error) {
    throw mapCategoryError(error, 'Daftar opsi kategori gagal dimuat.');
  }

  return data ?? [];
}

export async function createCategory(
  input: CategoryFormInput,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<CategoryRow> {
  const parsed = categoryFormSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      'VALIDATION',
      parsed.error.issues[0]?.message ?? 'Nama kategori tidak valid.',
      parsed.error,
    );
  }

  const { data, error } = await client
    .from('categories')
    .insert({ name: parsed.data.name })
    .select('id, name, created_at, updated_at')
    .single();

  if (error || !data) {
    throw mapCategoryError(error, 'Kategori gagal ditambahkan.');
  }

  return data;
}

export async function updateCategory(
  id: number,
  input: CategoryFormInput,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<CategoryRow> {
  const parsed = categoryFormSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      'VALIDATION',
      parsed.error.issues[0]?.message ?? 'Nama kategori tidak valid.',
      parsed.error,
    );
  }

  const { data, error } = await client
    .from('categories')
    .update({ name: parsed.data.name })
    .eq('id', id)
    .select('id, name, created_at, updated_at')
    .single();

  if (error || !data) {
    throw mapCategoryError(error, 'Perubahan kategori gagal disimpan.');
  }

  return data;
}

export async function deleteCategory(
  id: number,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<void> {
  const { error } = await client.from('categories').delete().eq('id', id);

  if (error) {
    throw mapCategoryError(error, 'Kategori gagal dihapus.');
  }
}
