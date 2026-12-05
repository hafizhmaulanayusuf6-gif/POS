import { z } from 'zod';
import { AppError, normalizeSupabaseError } from '@/lib/errors';
import { getSupabaseClient, type TypedSupabaseClient } from '@/lib/supabase';
import type { CreateSaleItemInput, CreateSaleResult, Json } from '@/types/database.types';

export const createSaleInputSchema = z.object({
  items: z
    .array(
      z.object({
        product_id: z.number().int().positive('ID produk tidak valid.'),
        quantity: z
          .number()
          .int()
          .min(1, 'Jumlah produk minimal 1.')
          .max(100_000, 'Jumlah produk maksimal 100.000.'),
      }),
    )
    .min(1, 'Keranjang masih kosong. Tambahkan produk terlebih dahulu.')
    .max(500, 'Jumlah baris item keranjang maksimal 500.'),
  member_id: z.number().int().positive().nullable().optional(),
  paid_amount: z
    .number()
    .int('Uang diterima harus berupa angka bulat.')
    .min(0, 'Uang diterima minimal Rp 0.')
    .max(999_999_999_999, 'Uang diterima melebihi batas maksimum.'),
  idempotency_key: z.uuid('Kunci idempotensi harus berupa UUID valid.'),
});

export type CreateSaleInput = z.infer<typeof createSaleInputSchema>;

export interface PosActiveMember {
  id: number;
  name: string;
  phone: string;
  email: string;
  status: 'aktif';
}

export interface CheckoutPayloadCore {
  items: CreateSaleItemInput[];
  member_id: number | null;
  paid_amount: number;
}

/**
 * Produces a canonical signature aligned with PostgreSQL create_sale()'s request_fingerprint
 * (merged duplicate product_ids sorted ascending + member_id + paid_amount).
 */
export function buildCheckoutPayloadSignature(payload: CheckoutPayloadCore): string {
  const merged = new Map<number, number>();
  for (const item of payload.items) {
    merged.set(item.product_id, (merged.get(item.product_id) ?? 0) + item.quantity);
  }
  const normalizedItems = [...merged.entries()]
    .sort(([a], [b]) => a - b)
    .map(([product_id, quantity]) => ({ product_id, quantity }));

  return JSON.stringify({
    member_id: payload.member_id ?? null,
    paid_amount: payload.paid_amount,
    items: normalizedItems,
  });
}

export function isAmbiguousCheckoutError(error: unknown): boolean {
  if (error instanceof AppError) {
    return error.code === 'NETWORK_ERROR';
  }
  const errObj = (error ?? {}) as { message?: string; name?: string; status?: number };
  const msg = (errObj.message ?? '').toLowerCase();
  const status = errObj.status;

  if (status && [502, 503, 504, 520, 522, 524].includes(status)) {
    return true;
  }

  return (
    errObj.name === 'AbortError' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('fetch failed') ||
    msg.includes('network request failed') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('load failed')
  );
}

export function mapCheckoutError(error: unknown): AppError {
  if (error instanceof AppError) return error;

  if (isAmbiguousCheckoutError(error)) {
    return new AppError(
      'NETWORK_ERROR',
      'Koneksi terputus saat memproses transaksi. Status transaksi belum terkonfirmasi. Klik Coba Lagi agar menggunakan kunci transaksi yang sama tanpa risiko duplikasi.',
      error,
    );
  }

  const errObj = (error ?? {}) as { code?: string; message?: string; status?: number };
  const rawMessage = typeof errObj.message === 'string' ? errObj.message.trim() : '';
  const lower = rawMessage.toLowerCase();

  if (
    errObj.status === 401 ||
    lower.includes('jwt expired') ||
    lower.includes('autentikasi diperlukan') ||
    lower.includes('invalid refresh token')
  ) {
    return new AppError(
      'UNAUTHORIZED',
      'Sesi login Anda telah berakhir. Silakan masuk kembali sebelum melanjutkan transaksi.',
      error,
    );
  }

  if (errObj.code === '23505' || lower.includes('kunci idempotensi')) {
    return new AppError(
      'CONFLICT',
      'Kunci transaksi sudah digunakan untuk isi transaksi berbeda. Mulai percobaan pembayaran baru.',
      error,
    );
  }

  if (errObj.code === '22003') {
    return new AppError(
      'VALIDATION',
      'Nominal atau jumlah transaksi melebihi batas yang didukung.',
      error,
    );
  }

  if (rawMessage.startsWith('Jumlah produk') || rawMessage.startsWith('ID produk')) {
    return new AppError('VALIDATION', rawMessage, error);
  }

  return normalizeSupabaseError(error, 'Transaksi gagal diproses. Silakan coba lagi.');
}

function isValidCreateSaleResult(data: unknown): data is CreateSaleResult {
  if (!data || typeof data !== 'object') return false;
  const candidate = data as Partial<CreateSaleResult>;
  return (
    candidate.success === true &&
    typeof candidate.order_id === 'number' &&
    typeof candidate.invoice_number === 'string' &&
    candidate.invoice_number.length > 0 &&
    typeof candidate.total === 'number' &&
    typeof candidate.paid_amount === 'number' &&
    typeof candidate.change_amount === 'number' &&
    Array.isArray(candidate.items)
  );
}

export async function createSale(
  input: CreateSaleInput,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<CreateSaleResult> {
  const parsed = createSaleInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      'VALIDATION',
      parsed.error.issues[0]?.message ?? 'Data transaksi tidak valid.',
      parsed.error,
    );
  }

  try {
    const { data, error } = await client.rpc('create_sale', {
      p_items: parsed.data.items as unknown as Json,
      p_member_id: parsed.data.member_id ?? null,
      p_paid_amount: parsed.data.paid_amount,
      p_idempotency_key: parsed.data.idempotency_key,
    });

    if (error) {
      throw mapCheckoutError(error);
    }

    if (!isValidCreateSaleResult(data)) {
      throw new AppError(
        'NETWORK_ERROR',
        'Respons server transaksi tidak lengkap. Coba ulangi dengan kunci transaksi yang sama untuk memastikan status.',
      );
    }

    return data;
  } catch (err) {
    throw mapCheckoutError(err);
  }
}

function sanitizePostgrestOrTerm(raw: string): string {
  return raw.replace(/[,()]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Fetches active members only (status = 'aktif') so both Admin and Kasir
 * stay aligned with RLS (members_select_admin_or_active_kasir) and create_sale().
 */
export async function searchActiveMembers(
  search = '',
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<PosActiveMember[]> {
  const cleanSearch = sanitizePostgrestOrTerm(search);

  let query = client
    .from('members')
    .select('id, name, phone, email, status')
    .eq('status', 'aktif')
    .order('name', { ascending: true })
    .limit(20);

  if (cleanSearch.length > 0) {
    query = query.or(
      `name.ilike.%${cleanSearch}%,phone.ilike.%${cleanSearch}%,email.ilike.%${cleanSearch}%`,
    );
  }

  const { data, error } = await query;

  if (error) {
    throw normalizeSupabaseError(error, 'Daftar member aktif gagal dimuat.');
  }

  return (data ?? []) as PosActiveMember[];
}
