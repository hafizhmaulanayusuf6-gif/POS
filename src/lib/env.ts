import { z } from 'zod';

const envSchema = z.object({
  VITE_SUPABASE_URL: z.url().max(2048).optional(),
  VITE_SUPABASE_ANON_KEY: z.string().min(20).max(2048).optional(),
  VITE_APP_NAME: z.string().min(1).max(100).default('ZieMarket'),
  VITE_APP_TIMEZONE: z.string().min(1).max(100).default('Asia/Jakarta'),
});

export interface AppEnvConfig {
  supabaseUrl: string | null;
  supabaseAnonKey: string | null;
  appName: string;
  appTimezone: string;
  isSupabaseConfigured: boolean;
}

export function parseAppEnv(raw: Record<string, unknown>): AppEnvConfig {
  const rawUrl = typeof raw.VITE_SUPABASE_URL === 'string' ? raw.VITE_SUPABASE_URL.trim() : '';
  const rawKey =
    typeof raw.VITE_SUPABASE_ANON_KEY === 'string' ? raw.VITE_SUPABASE_ANON_KEY.trim() : '';

  const isPlaceholderUrl = rawUrl === '' || rawUrl.includes('your-project-ref');
  const isPlaceholderKey = rawKey === '' || rawKey.includes('your-supabase-anon-key');

  const parsed = envSchema.safeParse({
    VITE_SUPABASE_URL: isPlaceholderUrl ? undefined : rawUrl,
    VITE_SUPABASE_ANON_KEY: isPlaceholderKey ? undefined : rawKey,
    VITE_APP_NAME:
      typeof raw.VITE_APP_NAME === 'string' && raw.VITE_APP_NAME.trim() !== ''
        ? raw.VITE_APP_NAME.trim()
        : undefined,
    VITE_APP_TIMEZONE:
      typeof raw.VITE_APP_TIMEZONE === 'string' && raw.VITE_APP_TIMEZONE.trim() !== ''
        ? raw.VITE_APP_TIMEZONE.trim()
        : undefined,
  });

  if (!parsed.success) {
    return {
      supabaseUrl: null,
      supabaseAnonKey: null,
      appName: 'ZieMarket',
      appTimezone: 'Asia/Jakarta',
      isSupabaseConfigured: false,
    };
  }

  const supabaseUrl = parsed.data.VITE_SUPABASE_URL ?? null;
  const supabaseAnonKey = parsed.data.VITE_SUPABASE_ANON_KEY ?? null;

  return {
    supabaseUrl,
    supabaseAnonKey,
    appName: parsed.data.VITE_APP_NAME,
    appTimezone: parsed.data.VITE_APP_TIMEZONE,
    isSupabaseConfigured: Boolean(supabaseUrl && supabaseAnonKey),
  };
}

export const appEnv: AppEnvConfig = parseAppEnv(
  import.meta.env as unknown as Record<string, unknown>,
);
