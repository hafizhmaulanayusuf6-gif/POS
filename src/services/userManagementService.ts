import { z } from 'zod';
import { AppError, normalizeSupabaseError } from '@/lib/errors';
import { getSupabaseClient, type TypedSupabaseClient } from '@/lib/supabase';
import type { Database } from '@/types/database.types';

const roleSchema = z.enum(['admin', 'kasir']);
const emailSchema = z
  .string()
  .trim()
  .max(255)
  .pipe(z.email('Alamat email tidak valid.'));

export const createUserSchema = z.object({
  action: z.literal('create'),
  name: z.string().trim().min(1, 'Nama wajib diisi.').max(255),
  email: emailSchema,
  password: z.string().min(8, 'Password minimal 8 karakter.').max(255),
  role: roleSchema,
});

export const updateUserSchema = z.object({
  action: z.literal('update'),
  userId: z.uuid('ID pengguna tidak valid.'),
  name: z.string().trim().min(1, 'Nama wajib diisi.').max(255),
  email: emailSchema,
  role: roleSchema,
  password: z
    .string()
    .max(255)
    .refine((val) => val.length === 0 || val.length >= 8, 'Password baru minimal 8 karakter.')
    .optional(),
});

export const deleteUserSchema = z.object({
  action: z.literal('delete'),
  userId: z.uuid('ID pengguna tidak valid.'),
});

export const manageUserPayloadSchema = z.discriminatedUnion('action', [
  createUserSchema,
  updateUserSchema,
  deleteUserSchema,
]);

export type ManageUserPayload = z.infer<typeof manageUserPayloadSchema>;

export type ManagedUserProfile = Database['public']['Tables']['profiles']['Row'];

export interface ManageUsersResponse {
  success: boolean;
  user?: ManagedUserProfile;
  deletedUserId?: string;
  error?: string;
}

export async function invokeManageUsers(
  payload: ManageUserPayload,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<ManageUsersResponse> {
  const parsed = manageUserPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError(
      'VALIDATION',
      parsed.error.issues[0]?.message ?? 'Input manajemen pengguna tidak valid.',
      parsed.error,
    );
  }

  const { data, error } = await client.functions.invoke<ManageUsersResponse>('manage-users', {
    body: parsed.data,
  });

  if (error) {
    throw normalizeSupabaseError(error, 'Gagal menghubungi layanan manajemen pengguna.');
  }

  if (!data || !data.success) {
    throw new AppError(
      'VALIDATION',
      data?.error ?? 'Operasi manajemen pengguna tidak berhasil.',
    );
  }

  return data;
}
