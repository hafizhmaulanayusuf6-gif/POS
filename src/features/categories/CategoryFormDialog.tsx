import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Loader2 } from 'lucide-react';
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
import {
  categoryFormSchema,
  type CategoryFormInput,
  type CategoryWithProductCount,
} from '@/services/categoryService';
import { AppError } from '@/lib/errors';

interface CategoryFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category: CategoryWithProductCount | null;
  onSubmitCategory: (input: CategoryFormInput) => Promise<void>;
}

export function CategoryFormDialog({
  open,
  onOpenChange,
  category,
  onSubmitCategory,
}: CategoryFormDialogProps) {
  const isEditing = Boolean(category);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CategoryFormInput>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: {
      name: category?.name ?? '',
    },
  });

  React.useEffect(() => {
    if (open) {
      setSubmitError(null);
      reset({ name: category?.name ?? '' });
    }
  }, [open, category, reset]);

  const handleFormSubmit = async (values: CategoryFormInput) => {
    setSubmitError(null);
    try {
      await onSubmitCategory(values);
      onOpenChange(false);
    } catch (err) {
      if (err instanceof AppError) {
        setSubmitError(err.message);
      } else if (err instanceof Error) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Gagal menyimpan kategori.');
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
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit Kategori' : 'Tambah Kategori'}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? 'Perbarui nama kategori. Nama kategori harus unik.'
              : 'Buat kategori baru untuk mengelompokkan produk di katalog.'}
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
          <div>
            <label htmlFor="category-name" className="mb-1.5 block text-sm font-medium text-ink">
              Nama Kategori
            </label>
            <Input
              id="category-name"
              placeholder="Contoh: Sembako, Minuman, Snack"
              maxLength={255}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'category-name-error' : undefined}
              {...register('name')}
            />
            {errors.name && (
              <p id="category-name-error" role="alert" className="mt-1.5 text-xs text-danger">
                {errors.name.message}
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
                <span>{isEditing ? 'Simpan Perubahan' : 'Simpan Kategori'}</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
