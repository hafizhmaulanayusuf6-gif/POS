import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Loader2 } from 'lucide-react';
import { z } from 'zod';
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
import { formatNumber } from '@/lib/format';
import type { ProductWithCategory } from '@/services/productService';
import type { AdjustStockInput } from '@/services/stockService';

const adjustStockFormSchema = z
  .object({
    movement_type: z.enum(['restock', 'adjustment']),
    quantity_change: z
      .number({ error: 'Jumlah perubahan stok wajib diisi.' })
      .int('Jumlah perubahan stok harus berupa bilangan bulat.')
      .refine((val) => val !== 0, 'Perubahan stok tidak boleh bernilai 0.'),
    reason: z.string().max(500, 'Catatan maksimal 500 karakter.'),
  })
  .refine((val) => val.movement_type !== 'restock' || val.quantity_change > 0, {
    message: 'Penambahan stok (restock) harus bernilai positif.',
    path: ['quantity_change'],
  });

type AdjustStockFormValues = z.infer<typeof adjustStockFormSchema>;

interface AdjustStockDialogProps {
  product: ProductWithCategory | null;
  onOpenChange: (open: boolean) => void;
  onSubmitAdjustment: (input: AdjustStockInput) => Promise<void>;
}

export function AdjustStockDialog({
  product,
  onOpenChange,
  onSubmitAdjustment,
}: AdjustStockDialogProps) {
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AdjustStockFormValues>({
    resolver: zodResolver(adjustStockFormSchema),
    defaultValues: {
      movement_type: 'restock',
      quantity_change: 1,
      reason: '',
    },
  });

  React.useEffect(() => {
    if (product) {
      setSubmitError(null);
      reset({
        movement_type: 'restock',
        quantity_change: 1,
        reason: '',
      });
    }
  }, [product, reset]);

  const movementType = watch('movement_type');
  const quantityChange = watch('quantity_change');
  const safeDelta = Number.isFinite(quantityChange) ? Math.trunc(quantityChange) : 0;
  const projectedStock = (product?.stock ?? 0) + safeDelta;

  const handleFormSubmit = async (values: AdjustStockFormValues) => {
    if (!product) return;
    if (product.stock + values.quantity_change < 0) {
      setSubmitError(
        `Stok akhir tidak boleh kurang dari 0 (stok saat ini ${formatNumber(product.stock)} unit).`,
      );
      return;
    }

    setSubmitError(null);
    try {
      await onSubmitAdjustment({
        product_id: product.id,
        movement_type: values.movement_type,
        quantity_change: values.quantity_change,
        reason: values.reason.trim() || null,
      });
      onOpenChange(false);
    } catch (err) {
      if (err instanceof AppError) {
        setSubmitError(err.message);
      } else if (err instanceof Error) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Penyesuaian stok gagal disimpan.');
      }
    }
  };

  return (
    <Dialog
      open={Boolean(product)}
      onOpenChange={(nextOpen) => {
        if (!isSubmitting) onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="max-w-md">
        {product && (
          <>
            <DialogHeader>
              <DialogTitle>Sesuaikan Stok</DialogTitle>
              <DialogDescription>
                Perubahan stok untuk <span className="font-semibold text-ink">{product.name}</span>{' '}
                dicatat ke ledger inventaris melalui RPC database.
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-canvas p-3">
              <div>
                <p className="text-xs text-ink-muted">Stok Saat Ini</p>
                <p className="mt-0.5 font-mono text-base font-semibold text-ink tabular-nums">
                  {formatNumber(product.stock)} unit
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-muted">Perkiraan Stok Akhir</p>
                <p
                  className={
                    projectedStock < 0
                      ? 'mt-0.5 font-mono text-base font-semibold text-danger tabular-nums'
                      : 'mt-0.5 font-mono text-base font-semibold text-accent tabular-nums'
                  }
                >
                  {formatNumber(projectedStock)} unit
                </p>
              </div>
            </div>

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
              <div>
                <label
                  htmlFor="stock-movement-type"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Jenis Pergerakan
                </label>
                <select
                  id="stock-movement-type"
                  disabled={isSubmitting}
                  className="flex min-h-[44px] sm:min-h-[40px] w-full rounded-lg border border-border-strong/75 bg-surface px-3 py-2 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent disabled:bg-surface-subtle disabled:opacity-60"
                  {...register('movement_type')}
                >
                  <option value="restock">Restock (Penambahan stok masuk)</option>
                  <option value="adjustment">Adjustment (Koreksi tambah atau kurang)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="stock-quantity-change"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  {movementType === 'restock' ? 'Jumlah Tambahan (Unit)' : 'Selisih Stok (+ atau -)'}
                </label>
                <Input
                  id="stock-quantity-change"
                  type="number"
                  step={1}
                  disabled={isSubmitting}
                  aria-invalid={Boolean(errors.quantity_change)}
                  aria-describedby="stock-quantity-hint"
                  {...register('quantity_change', { valueAsNumber: true })}
                />
                <p id="stock-quantity-hint" className="mt-1 text-xs text-ink-muted">
                  {movementType === 'restock'
                    ? 'Masukkan angka positif untuk menambah stok dari supplier.'
                    : 'Gunakan angka negatif (contoh: -2) untuk pengurangan barang rusak/hilang.'}
                </p>
                {errors.quantity_change && (
                  <p role="alert" className="mt-1 text-xs text-danger">
                    {errors.quantity_change.message}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="stock-reason"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Catatan (Opsional)
                </label>
                <Input
                  id="stock-reason"
                  placeholder="Contoh: Restok mingguan atau koreksi opname"
                  maxLength={500}
                  disabled={isSubmitting}
                  {...register('reason')}
                />
                {errors.reason && (
                  <p role="alert" className="mt-1 text-xs text-danger">
                    {errors.reason.message}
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
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>Simpan Stok</span>
                  )}
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
