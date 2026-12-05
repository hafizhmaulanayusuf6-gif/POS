import type { Session } from '@supabase/supabase-js';
import { z } from 'zod';
import { AppError, normalizeSupabaseError } from '@/lib/errors';
import { getSupabaseClient, type TypedSupabaseClient } from '@/lib/supabase';
import type { Database } from '@/types/database.types';
import type { UserRole } from '@/types/domain';

export type UserProfile = Database['public']['Tables']['profiles']['Row'];

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Email wajib diisi.')
    .email('Masukkan alamat email yang valid.'),
  password: z.string().min(1, 'Password wajib diisi.'),
});

export type LoginInput = z.infer<typeof loginSchema>;

export function isValidUserRole(value: unknown): value is UserRole {
  return value === 'admin' || value === 'kasir';
}

export function getDefaultRouteForRole(role: UserRole): string {
  return role === 'admin' ? '/' : '/cashier';
}

export function mapAuthError(error: unknown): AppError {
  if (error instanceof AppError) return error;

  const errObj = (error ?? {}) as { message?: string; status?: number; code?: string };
  const rawMessage = typeof errObj.message === 'string' ? errObj.message.trim() : '';
  const lower = rawMessage.toLowerCase();

  if (
    lower.includes('invalid login credentials') ||
    lower.includes('invalid_credentials') ||
    errObj.code === 'invalid_credentials'
  ) {
    return new AppError(
      'UNAUTHORIZED',
      'Email atau password salah. Periksa kembali kredensial Anda.',
      error,
    );
  }

  if (lower.includes('email not confirmed')) {
    return new AppError(
      'FORBIDDEN',
      'Email akun belum terverifikasi. Hubungi administrator toko.',
      error,
    );
  }

  if (errObj.status === 429 || lower.includes('too many requests') || lower.includes('rate limit')) {
    return new AppError(
      'UNAUTHORIZED',
      'Terlalu banyak percobaan login. Tunggu beberapa saat lalu coba lagi.',
      error,
    );
  }

  if (
    lower.includes('refresh token') ||
    lower.includes('jwt expired') ||
    lower.includes('session_not_found') ||
    lower.includes('session expired')
  ) {
    return new AppError(
      'UNAUTHORIZED',
      'Sesi login Anda telah berakhir. Silakan masuk kembali.',
      error,
    );
  }

  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('fetch failed')) {
    return new AppError(
      'DATABASE_ERROR',
      'Gagal terhubung ke server autentikasi. Periksa koneksi internet Anda.',
      error,
    );
  }

  return normalizeSupabaseError(error, 'Autentikasi gagal diproses. Silakan coba lagi.');
}

export async function fetchUserProfile(
  userId: string,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<UserProfile> {
  const { data, error } = await client
    .from('profiles')
    .select('id, name, email, role, created_at, updated_at')
    .eq('id', userId)
    .single();

  if (error) {
    const normalized = mapAuthError(error);
    if (normalized.code === 'NOT_FOUND') {
      throw new AppError(
        'FORBIDDEN',
        'Profil akun tidak ditemukan. Hubungi administrator toko.',
        error,
      );
    }
    throw normalized;
  }

  if (!data || !isValidUserRole(data.role)) {
    throw new AppError(
      'FORBIDDEN',
      'Peran akun tidak valid untuk mengakses ZieMarket. Hubungi administrator.',
    );
  }

  return data;
}

export async function signInWithPassword(
  input: LoginInput,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<{ session: Session; profile: UserProfile }> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      'VALIDATION',
      parsed.error.issues[0]?.message ?? 'Email dan password tidak valid.',
    );
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.session || !data.user) {
    throw mapAuthError(error ?? new Error('Invalid login credentials'));
  }

  try {
    const profile = await fetchUserProfile(data.user.id, client);
    return { session: data.session, profile };
  } catch (profileError) {
    // Prevent a half-authenticated session from lingering when profile lookup/role fails.
    await client.auth.signOut({ scope: 'local' }).catch(() => undefined);
    throw mapAuthError(profileError);
  }
}

export const ownProfileNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Nama wajib diisi.')
    .max(255, 'Nama maksimal 255 karakter.'),
});

export type OwnProfileNameInput = z.infer<typeof ownProfileNameSchema>;

export async function updateOwnProfileName(
  userId: string,
  input: OwnProfileNameInput,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<UserProfile> {
  const parsed = ownProfileNameSchema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      'VALIDATION',
      parsed.error.issues[0]?.message ?? 'Nama pengguna tidak valid.',
      parsed.error,
    );
  }

  // Strictly updates only the `name` column as permitted by GRANT UPDATE (name) and RLS.
  const { data, error } = await client
    .from('profiles')
    .update({ name: parsed.data.name })
    .eq('id', userId)
    .select('id, name, email, role, created_at, updated_at')
    .single();

  if (error || !data) {
    throw normalizeSupabaseError(error, 'Nama profil gagal diperbarui.');
  }

  return data;
}

export async function signOutSession(
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<void> {
  const { error } = await client.auth.signOut();
  if (error) {
    throw mapAuthError(error);
  }
}
