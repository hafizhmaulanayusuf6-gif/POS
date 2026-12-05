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
import { AppError } from '@/lib/errors';
import {
  memberFormSchema,
  type MemberFormInput,
  type MemberWithOrderCount,
} from '@/services/memberService';

interface MemberFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  member: MemberWithOrderCount | null;
  onSubmitMember: (input: MemberFormInput) => Promise<void>;
}

export function MemberFormDialog({
  open,
  onOpenChange,
  member,
  onSubmitMember,
}: MemberFormDialogProps) {
  const isEditing = Boolean(member);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<MemberFormInput>({
    resolver: zodResolver(memberFormSchema),
    defaultValues: {
      name: '',
      phone: '',
      email: '',
      address: '',
      status: 'aktif',
    },
  });

  React.useEffect(() => {
    if (open) {
      setSubmitError(null);
      reset({
        name: member?.name ?? '',
        phone: member?.phone ?? '',
        email: member?.email ?? '',
        address: member?.address ?? '',
        status: member?.status ?? 'aktif',
      });
    }
  }, [open, member, reset]);

  const watchedAddress = watch('address') ?? '';

  const handleFormSubmit = async (values: MemberFormInput) => {
    setSubmitError(null);
    try {
      await onSubmitMember(values);
      onOpenChange(false);
    } catch (err) {
      if (err instanceof AppError) {
        setSubmitError(err.message);
      } else if (err instanceof Error) {
        setSubmitError(err.message);
      } else {
        setSubmitError('Gagal menyimpan data member.');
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
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit Member' : 'Tambah Member'}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? 'Perbarui data pelanggan terdaftar. Member nonaktif tidak akan tampil di Kasir / POS.'
              : 'Daftarkan pelanggan baru untuk mempermudah pencatatan riwayat transaksi.'}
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
            <label htmlFor="member-name" className="mb-1.5 block text-sm font-medium text-ink">
              Nama Lengkap
            </label>
            <Input
              id="member-name"
              placeholder="Contoh: Siti Rahmawati"
              maxLength={255}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'member-name-error' : undefined}
              {...register('name')}
            />
            {errors.name && (
              <p id="member-name-error" role="alert" className="mt-1.5 text-xs text-danger">
                {errors.name.message}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="member-phone" className="mb-1.5 block text-sm font-medium text-ink">
                Nomor Telepon
              </label>
              <Input
                id="member-phone"
                type="tel"
                placeholder="0812-3456-7890"
                maxLength={20}
                disabled={isSubmitting}
                aria-invalid={Boolean(errors.phone)}
                aria-describedby={errors.phone ? 'member-phone-error' : undefined}
                {...register('phone')}
              />
              {errors.phone && (
                <p id="member-phone-error" role="alert" className="mt-1.5 text-xs text-danger">
                  {errors.phone.message}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="member-status" className="mb-1.5 block text-sm font-medium text-ink">
                Status Keanggotaan
              </label>
              <select
                id="member-status"
                disabled={isSubmitting}
                className="flex min-h-[44px] sm:min-h-[40px] w-full rounded-lg border border-border-strong/75 bg-surface px-3 py-2 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent disabled:bg-surface-subtle disabled:opacity-60"
                {...register('status')}
              >
                <option value="aktif">Aktif</option>
                <option value="nonaktif">Nonaktif</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="member-email" className="mb-1.5 block text-sm font-medium text-ink">
              Email
            </label>
            <Input
              id="member-email"
              type="email"
              placeholder="pelanggan@contoh.id"
              maxLength={255}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'member-email-error' : undefined}
              {...register('email')}
            />
            {errors.email && (
              <p id="member-email-error" role="alert" className="mt-1.5 text-xs text-danger">
                {errors.email.message}
              </p>
            )}
          </div>

          <div>
            <div className="mb-1.5 flex items-baseline justify-between gap-2">
              <label htmlFor="member-address" className="block text-sm font-medium text-ink">
                Alamat
              </label>
              <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                {watchedAddress.length}/1000
              </span>
            </div>
            <textarea
              id="member-address"
              rows={3}
              maxLength={1000}
              placeholder="Alamat lengkap pelanggan..."
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.address)}
              aria-describedby={errors.address ? 'member-address-error' : undefined}
              className="flex w-full rounded-lg border border-border-strong/75 bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted/80 transition-colors duration-150 hover:border-border-strong focus-visible:border-accent disabled:bg-surface-subtle disabled:opacity-60"
              {...register('address')}
            />
            {errors.address && (
              <p id="member-address-error" role="alert" className="mt-1.5 text-xs text-danger">
                {errors.address.message}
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
                <span>{isEditing ? 'Simpan Perubahan' : 'Simpan Member'}</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
