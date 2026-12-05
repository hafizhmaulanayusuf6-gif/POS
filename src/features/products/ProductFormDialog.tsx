import * as React from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { AppError } from '@/lib/errors';
import { formatIdr, formatNumber } from '@/lib/format';
import type { CategoryRow } from '@/services/categoryService';
import {
  productCreateSchema,
  type ProductCreateInput,
  type ProductUpdateInput,
  type ProductWithCategory,
} from '@/services/productService';
import {
  ALLOWED_PRODUCT_IMAGE_TYPES,
  validateProductImageFile,
} from '@/services/storageService';

interface ProductFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: ProductWithCategory | null;
  categories: Array<Pick<CategoryRow, 'id' | 'name'>>;
  categoriesLoading?: boolean;
  onCreateProduct: (payload: {
    input: ProductCreateInput;
    imageFile: File | null;
  }) => Promise<void>;
  onUpdateProduct: (payload: {
    id: number;
    input: ProductUpdateInput;
    currentImagePath: string | null;
    imageFile: File | null;
    removeImage: boolean;
  }) => Promise<void>;
}

export function ProductFormDialog({
  open,
  onOpenChange,
  product,
  categories,
  categoriesLoading = false,
  onCreateProduct,
  onUpdateProduct,
}: ProductFormDialogProps) {
  const isEditing = Boolean(product);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [imageError, setImageError] = React.useState<string | null>(null);
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [previewObjectUrl, setPreviewObjectUrl] = React.useState<string | null>(null);
  const [removeExistingImage, setRemoveExistingImage] = React.useState(false);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProductCreateInput>({
    resolver: zodResolver(productCreateSchema),
    defaultValues: {
      name: '',
      description: '',
      category_id: 0,
      price: 0,
      initial_stock: 0,
    },
  });

  React.useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    setImageError(null);
    setSelectedFile(null);
    setRemoveExistingImage(false);
    setPreviewObjectUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }

    reset({
      name: product?.name ?? '',
      description: product?.description ?? '',
      category_id: product?.category_id ?? categories[0]?.id ?? 0,
      price: product?.price ?? 0,
      initial_stock: 0,
    });
  }, [open, product, categories, reset]);

  React.useEffect(() => {
    return () => {
      if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
      }
    };
  }, [previewObjectUrl]);

  const watchedPrice = watch('price');
  const watchedDescription = watch('description') ?? '';
  const activePreviewUrl =
    previewObjectUrl ?? (!removeExistingImage ? product?.imageUrl ?? null : null);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    setImageError(null);
    const file = event.target.files?.[0] ?? null;
    if (!file) return;

    try {
      validateProductImageFile(file);
    } catch (err) {
      setImageError(err instanceof AppError ? err.message : 'File gambar tidak valid.');
      event.target.value = '';
      return;
    }

    const nextObjectUrl = URL.createObjectURL(file);
    setPreviewObjectUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextObjectUrl;
    });
    setSelectedFile(file);
    setRemoveExistingImage(false);
  }

  function handleRemoveImage() {
    setImageError(null);
    setSelectedFile(null);
    setRemoveExistingImage(true);
    setPreviewObjectUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  const handleFormSubmit = async (values: ProductCreateInput) => {
    setSubmitError(null);
    try {
      if (product) {
        await onUpdateProduct({
          id: product.id,
          input: {
            name: values.name,
            description: values.description,
            category_id: values.category_id,
            price: values.price,
          },
          currentImagePath: product.image_path,
          imageFile: selectedFile,
          removeImage: removeExistingImage,
        });
      } else {
        await onCreateProduct({
          input: values,
          imageFile: selectedFile,
        });
      }
      onOpenChange(false);
    } catch (err) {
      if (err instanceof AppError) {
        setSubmitError(err.message);
      } else if (err instanceof Error) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Gagal menyimpan data produk.');
      }
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isSubmitting) onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit Produk' : 'Tambah Produk'}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? 'Perbarui informasi katalog produk. Perubahan stok dilakukan melalui menu Sesuaikan Stok.'
              : 'Lengkapi detail produk untuk menambahkannya ke katalog toko.'}
          </DialogDescription>
        </DialogHeader>

        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-soft px-3.5 py-2.5 text-xs sm:text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit(handleFormSubmit)} noValidate className="space-y-4">
          {/* Product Image Upload */}
          <div>
            <span className="mb-1.5 block text-sm font-medium text-ink">
              Gambar Produk (Opsional)
            </span>
            <div className="flex flex-col gap-3 rounded-lg border border-border bg-canvas p-3 sm:flex-row sm:items-center">
              <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-surface">
                {activePreviewUrl ? (
                  <img
                    src={activePreviewUrl}
                    alt="Pratinjau gambar produk"
                    className="size-full object-cover"
                  />
                ) : (
                  <ImagePlus className="size-6 text-ink-muted" aria-hidden="true" />
                )}
              </div>

              <div className="min-w-0 flex-1 space-y-2">
                <input
                  ref={fileInputRef}
                  id="product-image-input"
                  type="file"
                  accept={ALLOWED_PRODUCT_IMAGE_TYPES.join(',')}
                  onChange={handleFileChange}
                  disabled={isSubmitting}
                  className="sr-only"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSubmitting}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus className="size-3.5" aria-hidden="true" />
                    <span>{activePreviewUrl ? 'Ganti Gambar' : 'Pilih Gambar'}</span>
                  </Button>
                  {activePreviewUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isSubmitting}
                      onClick={handleRemoveImage}
                      className="text-danger hover:bg-danger-soft hover:text-danger"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      <span>Hapus Gambar</span>
                    </Button>
                  )}
                </div>
                <p className="text-xs text-ink-muted">
                  {selectedFile
                    ? `File dipilih: ${selectedFile.name} (${Math.max(1, Math.round(selectedFile.size / 1024))} KB)`
                    : 'Format JPG, PNG, atau WEBP. Ukuran maksimal 2 MB.'}
                </p>
              </div>
            </div>
            {imageError && (
              <p role="alert" className="mt-1.5 text-xs text-danger">
                {imageError}
              </p>
            )}
          </div>

          {/* Product Name */}
          <div>
            <label htmlFor="product-name" className="mb-1.5 block text-sm font-medium text-ink">
              Nama Produk
            </label>
            <Input
              id="product-name"
              placeholder="Contoh: Beras Pandan Wangi 5 kg"
              maxLength={255}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'product-name-error' : undefined}
              {...register('name')}
            />
            {errors.name && (
              <p id="product-name-error" role="alert" className="mt-1.5 text-xs text-danger">
                {errors.name.message}
              </p>
            )}
          </div>

          {/* Category + Price */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="product-category"
                className="mb-1.5 block text-sm font-medium text-ink"
              >
                Kategori
              </label>
              <select
                id="product-category"
                disabled={isSubmitting || categoriesLoading || categories.length === 0}
                aria-invalid={Boolean(errors.category_id)}
                className="flex min-h-[44px] sm:min-h-[40px] w-full rounded-lg border border-border-strong/75 bg-surface px-3 py-2 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent disabled:bg-surface-subtle disabled:opacity-60"
                {...register('category_id', { valueAsNumber: true })}
              >
                <option value={0} disabled>
                  {categoriesLoading ? 'Memuat kategori...' : 'Pilih kategori'}
                </option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
              {!categoriesLoading && categories.length === 0 && (
                <p className="mt-1.5 text-xs text-warning">
                  Belum ada kategori.{' '}
                  <Link
                    to="/categories"
                    className="font-semibold underline"
                    onClick={() => onOpenChange(false)}
                  >
                    Buat kategori dulu
                  </Link>
                  .
                </p>
              )}
              {errors.category_id && (
                <p role="alert" className="mt-1.5 text-xs text-danger">
                  {errors.category_id.message}
                </p>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <label htmlFor="product-price" className="block text-sm font-medium text-ink">
                  Harga Jual (Rp)
                </label>
                {Number.isFinite(watchedPrice) && watchedPrice >= 0 && (
                  <span className="font-mono text-xs text-ink-muted tabular-nums">
                    {formatIdr(watchedPrice)}
                  </span>
                )}
              </div>
              <Input
                id="product-price"
                type="number"
                min={0}
                max={9999999999}
                step={1}
                placeholder="0"
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.price)}
                {...register('price', { valueAsNumber: true })}
              />
              {errors.price && (
                <p role="alert" className="mt-1.5 text-xs text-danger">
                  {errors.price.message}
                </p>
              )}
            </div>
          </div>

          {/* Stock handling: initial stock via RPC on create; read-only on edit */}
          {isEditing && product ? (
            <div className="rounded-lg border border-border bg-canvas px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-ink-muted">Stok Saat Ini</span>
                <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                  {formatNumber(product.stock)} unit
                </span>
              </div>
              <p className="mt-1 text-xs text-ink-muted">
                Stok tidak diubah dari form ini agar seluruh mutasi tercatat melalui RPC inventaris.
              </p>
            </div>
          ) : (
            <div>
              <label
                htmlFor="product-initial-stock"
                className="mb-1.5 block text-sm font-medium text-ink"
              >
                Stok Awal (Opsional)
              </label>
              <Input
                id="product-initial-stock"
                type="number"
                min={0}
                max={100000}
                step={1}
                placeholder="0"
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.initial_stock)}
                aria-describedby="product-initial-stock-hint"
                {...register('initial_stock', { valueAsNumber: true })}
              />
              <p id="product-initial-stock-hint" className="mt-1 text-xs text-ink-muted">
                Default 0. Jika diisi lebih dari 0, stok dicatat melalui RPC restock ke riwayat
                inventaris.
              </p>
              {errors.initial_stock && (
                <p role="alert" className="mt-1 text-xs text-danger">
                  {errors.initial_stock.message}
                </p>
              )}
            </div>
          )}

          {/* Description */}
          <div>
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <label htmlFor="product-description" className="block text-sm font-medium text-ink">
                Deskripsi
              </label>
              <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                {watchedDescription.length}/5000
              </span>
            </div>
            <textarea
              id="product-description"
              rows={3}
              maxLength={5000}
              placeholder="Keterangan singkat produk, ukuran kemasan, atau merek..."
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.description)}
              className="flex w-full rounded-lg border border-border-strong/75 bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted/80 transition-colors duration-150 hover:border-border-strong focus-visible:border-accent disabled:bg-surface-subtle disabled:opacity-60"
              {...register('description')}
            />
            {errors.description && (
              <p role="alert" className="mt-1.5 text-xs text-danger">
                {errors.description.message}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Batal
            </Button>
            <Button type="submit" disabled={isSubmitting || categories.length === 0}>
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>{selectedFile ? 'Mengunggah & menyimpan...' : 'Menyimpan...'}</span>
                </>
              ) : (
                <span>{isEditing ? 'Simpan Perubahan' : 'Simpan Produk'}</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
