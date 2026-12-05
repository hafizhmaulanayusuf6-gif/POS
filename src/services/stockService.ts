import { z } from 'zod';
import { AppError, normalizeSupabaseError } from '@/lib/errors';
import { getSupabaseClient, type TypedSupabaseClient } from '@/lib/supabase';
import type { AdjustStockResult } from '@/types/database.types';

export const adjustStockInputSchema = z
  .object({
    product_id: z.number().int().positive('ID produk tidak valid.'),
    quantity_change: z
      .number()
      .int('Perubahan stok harus berupa bilangan bulat.')
      .refine((val) => val !== 0, 'Perubahan stok tidak boleh bernilai 0.'),
    movement_type: z.enum(['restock', 'adjustment']),
    reason: z.string().max(500, 'Catatan maksimal 500 karakter.').nullable().optional(),
  })
  .refine((val) => val.movement_type !== 'restock' || val.quantity_change > 0, {
    message: 'Penambahan stok (restock) harus bernilai positif.',
    path: ['quantity_change'],
  });

export type AdjustStockInput = z.infer<typeof adjustStockInputSchema>;

export async function adjustProductStock(
  input: AdjustStockInput,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<AdjustStockResult> {
  const parsed = adjustStockInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      'VALIDATION',
      parsed.error.issues[0]?.message ?? 'Data penyesuaian stok tidak valid.',
      parsed.error,
    );
  }

  const { data, error } = await client.rpc('adjust_product_stock', {
    p_product_id: parsed.data.product_id,
    p_quantity_change: parsed.data.quantity_change,
    p_movement_type: parsed.data.movement_type,
    p_reason: parsed.data.reason ?? null,
  });

  if (error) {
    throw normalizeSupabaseError(error, 'Penyesuaian stok gagal disimpan.');
  }

  return data as unknown as AdjustStockResult;
}
