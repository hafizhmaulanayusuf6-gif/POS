import { AppError, normalizeSupabaseError } from '@/lib/errors';
import { getSupabaseClient, type TypedSupabaseClient } from '@/lib/supabase';

export const PRODUCT_IMAGES_BUCKET = 'product-images';
export const MAX_PRODUCT_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB
export const ALLOWED_PRODUCT_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

const MIME_TO_EXT: Record<(typeof ALLOWED_PRODUCT_IMAGE_TYPES)[number], string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function validateProductImageFile(file: Pick<File, 'type' | 'size'>): void {
  if (
    !(ALLOWED_PRODUCT_IMAGE_TYPES as readonly string[]).includes(file.type)
  ) {
    throw new AppError(
      'VALIDATION',
      'Format gambar harus JPG, PNG, atau WEBP.',
    );
  }

  if (file.size <= 0 || file.size > MAX_PRODUCT_IMAGE_BYTES) {
    throw new AppError(
      'VALIDATION',
      'Ukuran gambar maksimal 2 MB.',
    );
  }
}

export function buildProductImagePath(
  mimeType: (typeof ALLOWED_PRODUCT_IMAGE_TYPES)[number],
  uniqueId: string = crypto.randomUUID(),
): string {
  const ext = MIME_TO_EXT[mimeType];
  return `products/${Date.now()}-${uniqueId}.${ext}`;
}

export async function uploadProductImage(
  file: File,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<string> {
  validateProductImageFile(file);
  const path = buildProductImagePath(
    file.type as (typeof ALLOWED_PRODUCT_IMAGE_TYPES)[number],
  );

  const { error } = await client.storage.from(PRODUCT_IMAGES_BUCKET).upload(path, file, {
    contentType: file.type,
    cacheControl: '3600',
    upsert: false,
  });

  if (error) {
    throw normalizeSupabaseError(error, 'Gambar produk gagal diunggah.');
  }

  return path;
}

export async function removeProductImage(
  path: string,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<void> {
  const { error } = await client.storage.from(PRODUCT_IMAGES_BUCKET).remove([path]);
  if (error) {
    throw normalizeSupabaseError(error, 'Gambar produk gagal dihapus.');
  }
}

export function getProductImagePublicUrl(
  path: string | null,
  client: TypedSupabaseClient = getSupabaseClient(),
): string | null {
  if (!path) return null;
  const { data } = client.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}
