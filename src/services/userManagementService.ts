import { z } from 'zod';
import { AppError, normalizeSupabaseError } from '@/lib/errors';
import { getSupabaseClient, type TypedSupabaseClient } from '@/lib/supabase';
import type { Database } from '@/types/database.types';

const roleSchema = z.enum(['admin', 'kasir']);
const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(255, 'Email maksimal 255 karakter.')
  .pipe(z.email('Alamat email tidak valid.'));

export const createUserSchema = z.object({
  action: z.literal('create'),
  name: z
    .string()
    .trim()
    .min(1, 'Nama pengguna wajib diisi.')
    .max(255, 'Nama pengguna maksimal 255 karakter.'),
  email: emailSchema,
  password: z
    .string()
    .min(8, 'Password minimal 8 karakter.')
    .max(255, 'Password maksimal 255 karakter.'),
  role: roleSchema,
});

export const updateUserSchema = z.object({
  action: z.literal('update'),
  userId: z.uuid('ID pengguna tidak valid.'),
  name: z
    .string()
    .trim()
    .min(1, 'Nama pengguna wajib diisi.')
    .max(255, 'Nama pengguna maksimal 255 karakter.'),
  email: emailSchema,
  role: roleSchema,
  password: z
    .string()
    .max(255, 'Password maksimal 255 karakter.')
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

interface FunctionErrorLike {
  name?: string;
  message?: string;
  status?: number;
  context?: {
    status?: number;
    clone?: () => { json: () => Promise<unknown> };
    json?: () => Promise<unknown>;
  };
}

export async function mapManageUsersFunctionError(error: unknown): Promise<AppError> {
  if (error instanceof AppError) return error;

  const fnErr = (error ?? {}) as FunctionErrorLike;
  const rawMessage = typeof fnErr.message === 'string' ? fnErr.message.trim() : '';
  const lower = rawMessage.toLowerCase();

  if (
    fnErr.name === 'FunctionsFetchError' ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('failed to send a request')
  ) {
    return new AppError(
      'NETWORK_ERROR',
      'Gagal terhubung ke server manajemen pengguna. Periksa koneksi internet Anda.',
      error,
    );
  }

  const status = fnErr.context?.status ?? fnErr.status;
  let serverErrorMessage: string | null = null;

  if (fnErr.context) {
    try {
      const target = typeof fnErr.context.clone === 'function' ? fnErr.context.clone() : fnErr.context;
      if (typeof target.json === 'function') {
        const body = (await target.json()) as { error?: unknown; message?: unknown } | null;
        if (body && typeof body.error === 'string' && body.error.trim().length > 0) {
          serverErrorMessage = body.error.trim();
        } else if (body && typeof body.message === 'string' && body.message.trim().length > 0) {
          serverErrorMessage = body.message.trim();
        }
      }
    } catch {
      // Ignore non-JSON body and fall back to HTTP status mapping below.
    }
  }

  if (status === 400) {
    return new AppError(
      'VALIDATION',
      serverErrorMessage ?? 'Data pengguna yang dikirim tidak valid.',
      error,
    );
  }

  if (status === 401) {
    return new AppError(
      'UNAUTHORIZED',
      serverErrorMessage ?? 'Sesi autentikasi tidak valid atau telah berakhir. Silakan masuk kembali.',
      error,
    );
  }

  if (status === 403) {
    return new AppError(
      'FORBIDDEN',
      serverErrorMessage ?? 'Hanya administrator yang diizinkan mengelola pengguna.',
      error,
    );
  }

  if (status === 409) {
    return new AppError(
      'CONFLICT',
      serverErrorMessage ?? 'Operasi ditolak karena konflik data atau aturan proteksi administrator.',
      error,
    );
  }

  if (typeof status === 'number' && status >= 500) {
    return new AppError(
      'DATABASE_ERROR',
      serverErrorMessage ?? 'Terjadi gangguan pada server manajemen pengguna. Silakan coba lagi.',
      error,
    );
  }

  if (serverErrorMessage) {
    return new AppError('DATABASE_ERROR', serverErrorMessage, error);
  }

  return normalizeSupabaseError(error, 'Gagal menghubungi layanan manajemen pengguna.');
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
    throw await mapManageUsersFunctionError(error);
  }

  if (!data || !data.success) {
    throw new AppError(
      'VALIDATION',
      data?.error ?? 'Operasi manajemen pengguna tidak berhasil.',
    );
  }

  return data;
}
