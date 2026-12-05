import { z } from 'zod';
import { AppError, normalizeSupabaseError } from '@/lib/errors';
import { getSupabaseClient, type TypedSupabaseClient } from '@/lib/supabase';
import type { Database, MemberStatus } from '@/types/database.types';

export type MemberRow = Database['public']['Tables']['members']['Row'];

export interface MemberWithOrderCount extends MemberRow {
  ordersCount: number;
}

export type MemberStatusFilter = 'all' | MemberStatus;
export type MemberSortOption = 'name_asc' | 'name_desc' | 'newest' | 'oldest';

export interface MemberListParams {
  search?: string;
  status?: MemberStatusFilter;
  sortBy?: MemberSortOption;
  page?: number;
  pageSize?: number;
}

export interface PaginatedMembers {
  items: MemberWithOrderCount[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface MemberOrderSummary {
  totalTransactions: number;
  totalSpending: number;
  lastTransactionAt: string | null;
}

export interface MemberOrderRecord {
  id: number;
  invoice_number: string;
  total: number;
  paid_amount: number;
  created_at: string;
}

export interface PaginatedMemberOrders {
  items: MemberOrderRecord[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export const MEMBER_PHONE_REGEX = /^[0-9+\-\s()]+$/;

export const memberFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama member wajib diisi.')
    .max(255, 'Nama member maksimal 255 karakter.'),
  phone: z
    .string()
    .trim()
    .min(1, 'Nomor telepon wajib diisi.')
    .max(20, 'Nomor telepon maksimal 20 karakter.')
    .regex(
      MEMBER_PHONE_REGEX,
      'Nomor telepon hanya boleh berisi angka, spasi, +, -, atau tanda kurung.',
    ),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Email wajib diisi.')
    .max(255, 'Email maksimal 255 karakter.')
    .email('Masukkan alamat email yang valid.'),
  address: z
    .string()
    .trim()
    .min(1, 'Alamat wajib diisi.')
    .max(1000, 'Alamat maksimal 1.000 karakter.'),
  status: z.enum(['aktif', 'nonaktif']),
});

export type MemberFormInput = z.infer<typeof memberFormSchema>;

interface RawMemberWithCount extends MemberRow {
  orders?: Array<{ count: number }> | null;
}

function sanitizePostgrestOrTerm(raw: string): string {
  return raw.replace(/[,()]/g, ' ').replace(/\s+/g, ' ').trim();
}

function mapMemberError(error: unknown, fallback: string): AppError {
  const errObj = (error ?? {}) as { code?: string };
  if (errObj.code === '23505') {
    return new AppError(
      'CONFLICT',
      'Email member sudah terdaftar. Gunakan alamat email lain.',
      error,
    );
  }
  if (errObj.code === '23503') {
    return new AppError(
      'CONFLICT',
      'Member masih memiliki riwayat transaksi sehingga tidak dapat dihapus.',
      error,
    );
  }
  return normalizeSupabaseError(error, fallback);
}

export async function listMembers(
  params: MemberListParams = {},
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<PaginatedMembers> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, params.pageSize ?? 10));
  const search = sanitizePostgrestOrTerm(params.search ?? '');
  const status = params.status ?? 'all';
  const sortBy = params.sortBy ?? 'name_asc';
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = client
    .from('members')
    .select('id, name, address, phone, email, status, created_at, updated_at, orders(count)', {
      count: 'exact',
    });

  if (search.length > 0) {
    query = query.or(`name.ilike.%${search}%,phone.ilike.%${search}%,email.ilike.%${search}%`);
  }

  if (status !== 'all') {
    query = query.eq('status', status);
  }

  switch (sortBy) {
    case 'name_desc':
      query = query.order('name', { ascending: false }).order('id', { ascending: false });
      break;
    case 'newest':
      query = query.order('created_at', { ascending: false }).order('id', { ascending: false });
      break;
    case 'oldest':
      query = query.order('created_at', { ascending: true }).order('id', { ascending: true });
      break;
    case 'name_asc':
    default:
      query = query.order('name', { ascending: true }).order('id', { ascending: false });
      break;
  }

  const { data, count, error } = await query.range(from, to);

  if (error) {
    throw mapMemberError(error, 'Daftar member gagal dimuat.');
  }

  const rows = (data ?? []) as unknown as RawMemberWithCount[];
  const items: MemberWithOrderCount[] = rows.map((row) => ({
    id: row.id,
    name: row.name,
    address: row.address,
    phone: row.phone,
    email: row.email,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    ordersCount: row.orders?.[0]?.count ?? 0,
  }));

  return {
    items,
    totalCount: count ?? items.length,
    page,
    pageSize,
  };
}

export async function createMember(
  input: MemberFormInput,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<MemberRow> {
  const parsed = memberFormSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      'VALIDATION',
      parsed.error.issues[0]?.message ?? 'Data member tidak valid.',
      parsed.error,
    );
  }

  const { data, error } = await client
    .from('members')
    .insert({
      name: parsed.data.name,
      phone: parsed.data.phone,
      email: parsed.data.email,
      address: parsed.data.address,
      status: parsed.data.status,
    })
    .select('id, name, address, phone, email, status, created_at, updated_at')
    .single();

  if (error || !data) {
    throw mapMemberError(error, 'Member gagal ditambahkan.');
  }

  return data;
}

export async function updateMember(
  id: number,
  input: MemberFormInput,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<MemberRow> {
  const parsed = memberFormSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      'VALIDATION',
      parsed.error.issues[0]?.message ?? 'Data member tidak valid.',
      parsed.error,
    );
  }

  const { data, error } = await client
    .from('members')
    .update({
      name: parsed.data.name,
      phone: parsed.data.phone,
      email: parsed.data.email,
      address: parsed.data.address,
      status: parsed.data.status,
    })
    .eq('id', id)
    .select('id, name, address, phone, email, status, created_at, updated_at')
    .single();

  if (error || !data) {
    throw mapMemberError(error, 'Perubahan data member gagal disimpan.');
  }

  return data;
}

export async function deleteMember(
  id: number,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<void> {
  const { error } = await client.from('members').delete().eq('id', id);

  if (error) {
    throw mapMemberError(error, 'Member gagal dihapus.');
  }
}

export async function getMemberOrderSummary(
  memberId: number,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<MemberOrderSummary> {
  const { data, error } = await client
    .from('orders')
    .select('total, created_at')
    .eq('member_id', memberId)
    .order('created_at', { ascending: false });

  if (error) {
    throw mapMemberError(error, 'Ringkasan transaksi member gagal dimuat.');
  }

  const rows = data ?? [];
  const totalSpending = rows.reduce((sum, row) => sum + Number(row.total ?? 0), 0);

  return {
    totalTransactions: rows.length,
    totalSpending,
    lastTransactionAt: rows[0]?.created_at ?? null,
  };
}

export async function listMemberOrders(
  memberId: number,
  params: { page?: number; pageSize?: number } = {},
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<PaginatedMemberOrders> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.max(1, Math.min(50, params.pageSize ?? 5));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, count, error } = await client
    .from('orders')
    .select('id, invoice_number, total, paid_amount, created_at', { count: 'exact' })
    .eq('member_id', memberId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, to);

  if (error) {
    throw mapMemberError(error, 'Riwayat transaksi member gagal dimuat.');
  }

  const items = (data ?? []) as MemberOrderRecord[];
  return {
    items,
    totalCount: count ?? items.length,
    page,
    pageSize,
  };
}
