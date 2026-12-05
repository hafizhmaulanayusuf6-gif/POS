import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { appEnv } from '@/lib/env';
import { AppError } from '@/lib/errors';
import type { Database } from '@/types/database.types';

export type TypedSupabaseClient = SupabaseClient<Database>;

export const isSupabaseConfigured = appEnv.isSupabaseConfigured;

// shortcut: client remains null in Phase 1/2 preview when .env is unconfigured; Phase 3 services call getSupabaseClient().
export const supabase: TypedSupabaseClient | null =
  appEnv.supabaseUrl && appEnv.supabaseAnonKey
    ? createClient<Database>(appEnv.supabaseUrl, appEnv.supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      })
    : null;

export function getSupabaseClient(): TypedSupabaseClient {
  if (!supabase) {
    throw new AppError(
      'SUPABASE_NOT_CONFIGURED',
      'Koneksi Supabase belum dikonfigurasi. Lengkapi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di .env.',
    );
  }
  return supabase;
}
