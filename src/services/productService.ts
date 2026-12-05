import { z } from 'zod';
import { AppError, normalizeSupabaseError } from '@/lib/errors';
import { getSupabaseClient, type TypedSupabaseClient } from '@/lib/supabase';
import { adjustProductStock } from '@/services/stockService';
import {
  getProductImagePublicUrl,
  removeProductImage,
  uploadProductImage,
  validateProductImageFile,
} from '@/services/storageService';
import type { Database } from '@/types/database.types';

export type ProductRow = Database['public']['Tables']['products']['Row'];
export type ProductStockFilter = 'all' | 'available' | 'out_of_stock';

export interface ProductWithCategory extends ProductRow {
  categoryName: string;
  imageUrl: string | null;
}

export interface ProductListParams {
  search?: string;
  categoryId?: number | null;
  stockFilter?: ProductStockFilter;
  page?: number;
  pageSize?: number;
}

export interface PaginatedProducts {
  items: ProductWithCategory[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export const productBaseSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama produk wajib diisi.')
    .max(255, 'Nama produk maksimal 255 karakter.'),
  description: z.string().max(5000, 'Deskripsi maksimal 5.000 karakter.'),
  category_id: z
    .number({ error: 'Kategori produk wajib dipilih.' })
    .int('Kategori produk tidak valid.')
    .positive('Kategori produk wajib dipilih.'),
  price: z
    .number({ error: 'Harga jual wajib diisi dengan angka.' })
    .int('Harga jual harus berupa bilangan bulat Rupiah.')
    .min(0, 'Harga jual tidak boleh negatif.')
    .max(9_999_999_999, 'Harga jual maksimal Rp9.999.999.999.'),
});

export const productCreateSchema = productBaseSchema.extend({
  initial_stock: z
    .number({ error: 'Stok awal harus berupa angka.' })
    .int('Stok awal harus berupa bilangan bulat.')
    .min(0, 'Stok awal tidak boleh negatif.')
    .max(100_000, 'Stok awal maksimal 100.000 unit.'),
});

export const productUpdateSchema = productBaseSchema;

export type ProductCreateInput = z.infer<typeof productCreateSchema>;
export type ProductUpdateInput = z.infer<typeof productUpdateSchema>;

export interface CreateProductResult {
  product: ProductRow;
  initialStockWarning: string | null;
}

interface RawProductRow extends ProductRow {
  categories?: { id: number; name: string } | Array<{ id: number; name: string }> | null;
}

function sanitizePostgrestOrTerm(raw: string): string {
  return raw.replace(/[,()]/g, ' ').replace(/\s+/g, ' ').trim();
}

function extractCategoryName(categories: RawProductRow['categories']): string {
  if (!categories) return 'Tanpa kategori';
  if (Array.isArray(categories)) return categories[0]?.name ?? 'Tanpa kategori';
  return categories.name ?? 'Tanpa kategori';
}

function mapProductError(error: unknown, fallback: string): AppError {
  const errObj = (error ?? {}) as { code?: string };
  if (errObj.code === '23503') {
    return new AppError(
      'CONFLICT',
      'Produk sudah memiliki riwayat transaksi atau pergerakan stok sehingga tidak dapat dihapus.',
      error,
    );
  }
  return normalizeSupabaseError(error, fallback);
}

async function safeRemoveUnusedImage(
  imagePath: string | null,
  client: TypedSupabaseClient,
): Promise<void> {
  if (!imagePath) return;

  try {
    const { count, error } = await client
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('image_path', imagePath);

    if (!error && (count ?? 0) === 0) {
      await removeProductImage(imagePath, client);
    }
  } catch {
    // Cleanup failure should never overwrite a committed database operation.
  }
}

export async function listProducts(
  params: ProductListParams = {},
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<PaginatedProducts> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, params.pageSize ?? 10));
  const search = sanitizePostgrestOrTerm(params.search ?? '');
  const categoryId = params.categoryId ?? null;
  const stockFilter = params.stockFilter ?? 'all';
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = client
    .from('products')
    .select(
      'id, name, description, category_id, price, stock, image_path, created_at, updated_at, categories(id, name)',
      { count: 'exact' },
    )
    .order('name', { ascending: true })
    .order('id', { ascending: false })
    .range(from, to);

  if (search.length > 0) {
    query = query.or(`name.ilike.%${search}%,description.ilike.%${search}%`);
  }

  if (categoryId && categoryId > 0) {
    query = query.eq('category_id', categoryId);
  }

  if (stockFilter === 'available') {
    query = query.gt('stock', 0);
  } else if (stockFilter === 'out_of_stock') {
    query = query.eq('stock', 0);
  }

  const { data, count, error } = await query;

  if (error) {
    throw mapProductError(error, 'Daftar produk gagal dimuat.');
  }

  const rows = (data ?? []) as unknown as RawProductRow[];
  const items: ProductWithCategory[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    category_id: row.category_id,
    price: row.price,
    stock: row.stock,
    image_path: row.image_path,
    created_at: row.created_at,
    updated_at: row.updated_at,
    categoryName: extractCategoryName(row.categories),
    imageUrl: getProductImagePublicUrl(row.image_path, client),
  }));

  return {
    items,
    totalCount: count ?? items.length,
    page,
    pageSize,
  };
}

export async function createProduct(
  input: ProductCreateInput,
  options: { imageFile?: File | null } = {},
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<CreateProductResult> {
  const parsed = productCreateSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      'VALIDATION',
      parsed.error.issues[0]?.message ?? 'Data produk tidak valid.',
      parsed.error,
    );
  }

  let uploadedPath: string | null = null;
  if (options.imageFile) {
    validateProductImageFile(options.imageFile);
    uploadedPath = await uploadProductImage(options.imageFile, client);
  }

  let inserted: ProductRow;
  try {
    // Stock is omitted intentionally so DB default (0) applies; initial stock > 0 goes through adjust_product_stock RPC.
    const { data, error } = await client
      .from('products')
      .insert({
        name: parsed.data.name,
        description: parsed.data.description,
        category_id: parsed.data.category_id,
        price: parsed.data.price,
        image_path: uploadedPath,
      })
      .select('id, name, description, category_id, price, stock, image_path, created_at, updated_at')
      .single();

    if (error || !data) {
      throw mapProductError(error, 'Produk gagal ditambahkan.');
    }
    inserted = data;
  } catch (err) {
    if (uploadedPath) {
      await removeProductImage(uploadedPath, client).catch(() => undefined);
    }
    throw err;
  }

  let initialStockWarning: string | null = null;
  if (parsed.data.initial_stock > 0) {
    try {
      const stockRes = await adjustProductStock(
        {
          product_id: inserted.id,
          quantity_change: parsed.data.initial_stock,
          movement_type: 'restock',
          reason: 'Stok awal produk',
        },
        client,
      );
      inserted = { ...inserted, stock: stockRes.new_stock };
    } catch (rpcErr) {
      const mapped = normalizeSupabaseError(
        rpcErr,
        'Produk berhasil dibuat dengan stok 0, namun pencatatan stok awal gagal.',
      );
      initialStockWarning = mapped.message;
    }
  }

  return { product: inserted, initialStockWarning };
}

export async function updateProduct(
  id: number,
  input: ProductUpdateInput,
  options: {
    currentImagePath: string | null;
    imageFile?: File | null;
    removeImage?: boolean;
  },
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<ProductRow> {
  const parsed = productUpdateSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      'VALIDATION',
      parsed.error.issues[0]?.message ?? 'Data produk tidak valid.',
      parsed.error,
    );
  }

  let uploadedPath: string | null = null;
  if (options.imageFile) {
    validateProductImageFile(options.imageFile);
    uploadedPath = await uploadProductImage(options.imageFile, client);
  }

  const nextImagePath = uploadedPath
    ? uploadedPath
    : options.removeImage
      ? null
      : options.currentImagePath;

  let updated: ProductRow;
  try {
    // Stock is NEVER mutated via direct products UPDATE; stock changes use adjust_product_stock RPC.
    const { data, error } = await client
      .from('products')
      .update({
        name: parsed.data.name,
        description: parsed.data.description,
        category_id: parsed.data.category_id,
        price: parsed.data.price,
        image_path: nextImagePath,
      })
      .eq('id', id)
      .select('id, name, description, category_id, price, stock, image_path, created_at, updated_at')
      .single();

    if (error || !data) {
      throw mapProductError(error, 'Perubahan produk gagal disimpan.');
    }
    updated = data;
  } catch (err) {
    if (uploadedPath) {
      await removeProductImage(uploadedPath, client).catch(() => undefined);
    }
    throw err;
  }

  if (options.currentImagePath && options.currentImagePath !== nextImagePath) {
    await safeRemoveUnusedImage(options.currentImagePath, client);
  }

  return updated;
}

export async function deleteProduct(
  product: Pick<ProductRow, 'id' | 'image_path'>,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<void> {
  const { error } = await client.from('products').delete().eq('id', product.id);

  if (error) {
    throw mapProductError(error, 'Produk gagal dihapus.');
  }

  if (product.image_path) {
    await safeRemoveUnusedImage(product.image_path, client);
  }
}
