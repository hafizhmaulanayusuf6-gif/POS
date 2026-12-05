import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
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
import type { ManagedUserProfile } from '@/services/userManagementService';
import {
  createUserFormSchema,
  editUserFormSchema,
  type CreateUserFormInput,
  type EditUserFormInput,
} from '@/services/userService';

interface UserFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: ManagedUserProfile | null;
  currentUserId: string | null;
  onCreateUser: (input: CreateUserFormInput) => Promise<void>;
  onUpdateUser: (userId: string, input: EditUserFormInput) => Promise<void>;
}

export function UserFormDialog({
  open,
  onOpenChange,
  user,
  currentUserId,
  onCreateUser,
  onUpdateUser,
}: UserFormDialogProps) {
  const isEditing = Boolean(user);
  const isSelf = Boolean(user && currentUserId && user.id === currentUserId);

  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [showPassword, setShowPassword] = React.useState(false);
  const [pendingRoleChange, setPendingRoleChange] = React.useState<EditUserFormInput | null>(null);
  const [confirmingRole, setConfirmingRole] = React.useState(false);

  const createForm = useForm<CreateUserFormInput>({
    resolver: zodResolver(createUserFormSchema),
    defaultValues: {
      name: '',
      email: '',
      password: '',
      role: 'kasir',
    },
  });

  const editForm = useForm<EditUserFormInput>({
    resolver: zodResolver(editUserFormSchema),
    defaultValues: {
      name: '',
      email: '',
      role: 'kasir',
    },
  });

  React.useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    setShowPassword(false);
    setPendingRoleChange(null);
    setConfirmingRole(false);

    if (user) {
      editForm.reset({
        name: user.name,
        email: user.email,
        role: user.role,
      });
    } else {
      createForm.reset({
        name: '',
        email: '',
        password: '',
        role: 'kasir',
      });
    }
  }, [open, user, createForm, editForm]);

  const isBusy =
    createForm.formState.isSubmitting || editForm.formState.isSubmitting || confirmingRole;

  function extractMessage(err: unknown, fallback: string): string {
    if (err instanceof AppError) return err.message;
    if (err instanceof Error) return err.message;
    return fallback;
  }

  async function handleCreateSubmit(values: CreateUserFormInput) {
    setSubmitError(null);
    try {
      await onCreateUser(values);
      onOpenChange(false);
    } catch (err) {
      setSubmitError(extractMessage(err, 'Gagal menambahkan pengguna baru.'));
    }
  }

  async function executeEdit(values: EditUserFormInput) {
    if (!user) return;
    setSubmitError(null);
    try {
      await onUpdateUser(user.id, values);
      setPendingRoleChange(null);
      onOpenChange(false);
    } catch (err) {
      setPendingRoleChange(null);
      setSubmitError(extractMessage(err, 'Gagal menyimpan perubahan pengguna.'));
    }
  }

  async function handleEditSubmit(values: EditUserFormInput) {
    if (!user) return;
    const safeValues: EditUserFormInput = isSelf ? { ...values, role: user.role } : values;

    // Require explicit confirmation before changing a user's access role.
    if (!isSelf && safeValues.role !== user.role) {
      setSubmitError(null);
      setPendingRoleChange(safeValues);
      return;
    }

    await executeEdit(safeValues);
  }

  async function handleConfirmRoleChange() {
    if (!pendingRoleChange) return;
    setConfirmingRole(true);
    try {
      await executeEdit(pendingRoleChange);
    } finally {
      setConfirmingRole(false);
    }
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!isBusy) onOpenChange(nextOpen);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{isEditing ? 'Edit Pengguna' : 'Tambah Pengguna'}</DialogTitle>
            <DialogDescription>
              {isEditing
                ? 'Perbarui nama, email, atau peran pengguna melalui Edge Function manage-users.'
                : 'Buat akun staff baru (default Kasir). Registrasi publik tetap dinonaktifkan.'}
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

          {isEditing ? (
            <form
              onSubmit={editForm.handleSubmit(handleEditSubmit)}
              noValidate
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="edit-user-name"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Nama Lengkap
                </label>
                <Input
                  id="edit-user-name"
                  placeholder="Nama pengguna"
                  maxLength={255}
                  disabled={isBusy}
                  aria-invalid={Boolean(editForm.formState.errors.name)}
                  {...editForm.register('name')}
                />
                {editForm.formState.errors.name && (
                  <p role="alert" className="mt-1.5 text-xs text-danger">
                    {editForm.formState.errors.name.message}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="edit-user-email"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Email
                </label>
                <Input
                  id="edit-user-email"
                  type="email"
                  placeholder="staff@toko.id"
                  maxLength={255}
                  disabled={isBusy}
                  aria-invalid={Boolean(editForm.formState.errors.email)}
                  {...editForm.register('email')}
                />
                {editForm.formState.errors.email && (
                  <p role="alert" className="mt-1.5 text-xs text-danger">
                    {editForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="edit-user-role"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Peran (Role)
                </label>
                <select
                  id="edit-user-role"
                  disabled={isBusy || isSelf}
                  className="flex min-h-[44px] sm:min-h-[40px] w-full rounded-lg border border-border-strong/75 bg-surface px-3 py-2 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent disabled:bg-surface-subtle disabled:opacity-60"
                  {...editForm.register('role')}
                >
                  <option value="kasir">Kasir (Akses POS)</option>
                  <option value="admin">Admin (Akses penuh)</option>
                </select>
                {isSelf && (
                  <p className="mt-1.5 text-xs text-ink-muted">
                    Role akun yang sedang digunakan tidak dapat diubah.
                  </p>
                )}
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isBusy}>
                  Batal
                </Button>
                <Button type="submit" disabled={isBusy}>
                  {isBusy ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      <span>Menyimpan...</span>
                    </>
                  ) : (
                    <span>Simpan Perubahan</span>
                  )}
                </Button>
              </DialogFooter>
            </form>
          ) : (
            <form
              onSubmit={createForm.handleSubmit(handleCreateSubmit)}
              noValidate
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="create-user-name"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Nama Lengkap
                </label>
                <Input
                  id="create-user-name"
                  placeholder="Contoh: Budi Santoso"
                  maxLength={255}
                  disabled={isBusy}
                  aria-invalid={Boolean(createForm.formState.errors.name)}
                  {...createForm.register('name')}
                />
                {createForm.formState.errors.name && (
                  <p role="alert" className="mt-1.5 text-xs text-danger">
                    {createForm.formState.errors.name.message}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="create-user-email"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Email
                </label>
                <Input
                  id="create-user-email"
                  type="email"
                  autoComplete="off"
                  placeholder="kasir@toko.id"
                  maxLength={255}
                  disabled={isBusy}
                  aria-invalid={Boolean(createForm.formState.errors.email)}
                  {...createForm.register('email')}
                />
                {createForm.formState.errors.email && (
                  <p role="alert" className="mt-1.5 text-xs text-danger">
                    {createForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="create-user-password"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Password Awal
                </label>
                <div className="relative">
                  <Input
                    id="create-user-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Minimal 8 karakter"
                    maxLength={255}
                    className="pr-11"
                    disabled={isBusy}
                    aria-invalid={Boolean(createForm.formState.errors.password)}
                    {...createForm.register('password')}
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                    className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-ink-muted hover:bg-surface-subtle hover:text-ink"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {createForm.formState.errors.password && (
                  <p role="alert" className="mt-1.5 text-xs text-danger">
                    {createForm.formState.errors.password.message}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="create-user-role"
                  className="mb-1.5 block text-sm font-medium text-ink"
                >
                  Peran (Role)
                </label>
                <select
                  id="create-user-role"
                  disabled={isBusy}
                  className="flex min-h-[44px] sm:min-h-[40px] w-full rounded-lg border border-border-strong/75 bg-surface px-3 py-2 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent disabled:bg-surface-subtle disabled:opacity-60"
                  {...createForm.register('role')}
                >
                  <option value="kasir">Kasir (Default - Akses POS)</option>
                  <option value="admin">Admin (Akses penuh)</option>
                </select>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isBusy}>
                  Batal
                </Button>
                <Button type="submit" disabled={isBusy}>
                  {isBusy ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      <span>Membuat akun...</span>
                    </>
                  ) : (
                    <span>Buat Pengguna</span>
                  )}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(pendingRoleChange && user)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !confirmingRole) {
            setPendingRoleChange(null);
          }
        }}
        title="Konfirmasi Perubahan Peran"
        description={
          user && pendingRoleChange
            ? pendingRoleChange.role === 'admin'
              ? `Anda akan mempromosikan "${user.name}" (${user.email}) dari Kasir menjadi Admin. Pengguna ini akan memperoleh akses penuh ke manajemen toko dan pengguna.`
              : `Anda akan menurunkan peran "${user.name}" (${user.email}) dari Admin menjadi Kasir. Hak akses administratif pengguna ini akan dicabut.`
            : ''
        }
        confirmLabel="Ya, Ubah Peran"
        cancelLabel="Batal"
        variant={pendingRoleChange?.role === 'kasir' ? 'danger' : 'primary'}
        isPending={confirmingRole}
        onConfirm={() => void handleConfirmRoleChange()}
      />
    </>
  );
}
