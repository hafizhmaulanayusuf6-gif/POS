export type AppErrorCode =
  | 'SUPABASE_NOT_CONFIGURED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'VALIDATION'
  | 'CONFLICT'
  | 'NOT_FOUND'
  | 'INSUFFICIENT_STOCK'
  | 'NETWORK_ERROR'
  | 'DATABASE_ERROR';

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly cause?: unknown;

  constructor(code: AppErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.cause = cause;
  }
}

interface PostgresLikeError {
  code?: string;
  message?: string;
  details?: string | null;
  status?: number;
}

const SAFE_DOMAIN_PREFIXES = [
  'Stok ',
  'Uang diterima',
  'Keranjang masih kosong',
  'Kunci idempotensi',
  'Pelanggan yang dipilih',
  'Member ',
  'Ada produk yang sudah tidak tersedia',
  'Minimal harus ada satu akun admin',
  'Perubahan peran',
  'Akun ',
  'Role akun admin',
  'Hanya administrator',
  'Email sudah digunakan',
  'Password ',
  'Produk tidak ditemukan',
  'Stok akhir produk',
];

function isSafeDomainMessage(message: string): boolean {
  return SAFE_DOMAIN_PREFIXES.some((prefix) => message.startsWith(prefix));
}

export function normalizeSupabaseError(
  error: unknown,
  fallbackMessage = 'Terjadi kesalahan saat memproses permintaan.',
): AppError {
  if (error instanceof AppError) return error;

  const pgErr = (error ?? {}) as PostgresLikeError;
  const rawMessage = typeof pgErr.message === 'string' ? pgErr.message.trim() : '';

  if (rawMessage && isSafeDomainMessage(rawMessage)) {
    if (rawMessage.startsWith('Stok ')) {
      return new AppError('INSUFFICIENT_STOCK', rawMessage, error);
    }
    if (pgErr.code === '42501') {
      return new AppError('FORBIDDEN', rawMessage, error);
    }
    if (pgErr.code === '23505') {
      return new AppError('CONFLICT', rawMessage, error);
    }
    if (pgErr.code === 'P0002') {
      return new AppError('NOT_FOUND', rawMessage, error);
    }
    return new AppError('VALIDATION', rawMessage, error);
  }

  switch (pgErr.code) {
    case '42501':
      return new AppError('FORBIDDEN', 'Anda tidak memiliki izin untuk melakukan tindakan ini.', error);
    case '23505':
      return new AppError('CONFLICT', 'Data sudah ada dan tidak boleh duplikat.', error);
    case '23503':
      return new AppError(
        'CONFLICT',
        'Data masih digunakan oleh transaksi atau entitas lain sehingga tidak dapat dihapus.',
        error,
      );
    case '23514':
    case '22023':
    case '22P02':
      return new AppError('VALIDATION', 'Data yang dikirim tidak sesuai ketentuan validasi.', error);
    case 'P0002':
    case 'PGRST116':
      return new AppError('NOT_FOUND', 'Data yang diminta tidak ditemukan.', error);
    default:
      break;
  }

  if (pgErr.status === 401) {
    return new AppError('UNAUTHORIZED', 'Sesi login telah berakhir. Silakan masuk kembali.', error);
  }
  if (pgErr.status === 403) {
    return new AppError('FORBIDDEN', 'Akses ditolak untuk peran akun Anda.', error);
  }

  return new AppError('DATABASE_ERROR', fallbackMessage, error);
}
