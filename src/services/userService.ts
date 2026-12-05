import { z } from 'zod';
import { AppError, normalizeSupabaseError } from '@/lib/errors';
import { getSupabaseClient, type TypedSupabaseClient } from '@/lib/supabase';
import {
  invokeManageUsers,
  type ManagedUserProfile,
} from '@/services/userManagementService';
import type { UserRole } from '@/types/domain';

export type UserRoleFilter = 'all' | UserRole;
export type UserSortOption = 'name_asc' | 'name_desc' | 'newest' | 'oldest';

export interface UserListParams {
  search?: string;
  role?: UserRoleFilter;
  sortBy?: UserSortOption;
  page?: number;
  pageSize?: number;
}

export interface PaginatedUsers {
  items: ManagedUserProfile[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export const createUserFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama pengguna wajib diisi.')
    .max(255, 'Nama pengguna maksimal 255 karakter.'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Email wajib diisi.')
    .max(255, 'Email maksimal 255 karakter.')
    .email('Masukkan alamat email yang valid.'),
  password: z
    .string()
    .min(8, 'Password minimal 8 karakter.')
    .max(255, 'Password maksimal 255 karakter.'),
  role: z.enum(['admin', 'kasir']),
});

export const editUserFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama pengguna wajib diisi.')
    .max(255, 'Nama pengguna maksimal 255 karakter.'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Email wajib diisi.')
    .max(255, 'Email maksimal 255 karakter.')
    .email('Masukkan alamat email yang valid.'),
  role: z.enum(['admin', 'kasir']),
});

export type CreateUserFormInput = z.infer<typeof createUserFormSchema>;
export type EditUserFormInput = z.infer<typeof editUserFormSchema>;

function sanitizePostgrestOrTerm(raw: string): string {
  return raw.replace(/[,()]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Lists user profiles strictly from public.profiles (never touches auth.users from browser).
 */
export async function listUsers(
  params: UserListParams = {},
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<PaginatedUsers> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, params.pageSize ?? 10));
  const search = sanitizePostgrestOrTerm(params.search ?? '');
  const role = params.role ?? 'all';
  const sortBy = params.sortBy ?? 'name_asc';
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = client
    .from('profiles')
    .select('id, name, email, role, created_at, updated_at', { count: 'exact' });

  if (search.length > 0) {
    query = query.or(`name.ilike.%${search}%,email.ilike.%${search}%`);
  }

  if (role !== 'all') {
    query = query.eq('role', role);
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
    throw normalizeSupabaseError(error, 'Daftar pengguna gagal dimuat.');
  }

  const items = (data ?? []) as ManagedUserProfile[];
  return {
    items,
    totalCount: count ?? items.length,
    page,
    pageSize,
  };
}

export async function createManagedUser(
  input: CreateUserFormInput,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<ManagedUserProfile> {
  const parsed = createUserFormSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      'VALIDATION',
      parsed.error.issues[0]?.message ?? 'Data pengguna baru tidak valid.',
      parsed.error,
    );
  }

  const response = await invokeManageUsers(
    {
      action: 'create',
      name: parsed.data.name,
      email: parsed.data.email,
      password: parsed.data.password,
      role: parsed.data.role,
    },
    client,
  );

  if (!response.user) {
    throw new AppError('DATABASE_ERROR', 'Respons pembuatan pengguna tidak lengkap.');
  }

  return response.user;
}

export async function updateManagedUser(
  userId: string,
  input: EditUserFormInput,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<ManagedUserProfile> {
  const parsed = editUserFormSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      'VALIDATION',
      parsed.error.issues[0]?.message ?? 'Data perubahan pengguna tidak valid.',
      parsed.error,
    );
  }

  const response = await invokeManageUsers(
    {
      action: 'update',
      userId,
      name: parsed.data.name,
      email: parsed.data.email,
      role: parsed.data.role,
    },
    client,
  );

  if (!response.user) {
    throw new AppError('DATABASE_ERROR', 'Respons pembaruan pengguna tidak lengkap.');
  }

  return response.user;
}

export async function deleteManagedUser(
  userId: string,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<string> {
  const response = await invokeManageUsers(
    {
      action: 'delete',
      userId,
    },
    client,
  );

  return response.deletedUserId ?? userId;
}
