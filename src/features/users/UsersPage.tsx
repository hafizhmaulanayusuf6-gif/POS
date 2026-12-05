import * as React from 'react';
import { Pencil, Plus, ShieldCheck, Trash2, User } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { PaginationBar } from '@/components/shared/PaginationBar';
import { StateCard } from '@/components/shared/StateCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SearchInput } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuth } from '@/features/auth/useAuth';
import { UserFormDialog } from '@/features/users/UserFormDialog';
import {
  useCreateUserMutation,
  useDeleteUserMutation,
  useUpdateUserMutation,
  useUsersQuery,
} from '@/features/users/useUsers';
import { AppError } from '@/lib/errors';
import { formatJakartaDateTime, formatNumber } from '@/lib/format';
import type { ManagedUserProfile } from '@/services/userManagementService';
import type {
  CreateUserFormInput,
  EditUserFormInput,
  UserRoleFilter,
  UserSortOption,
} from '@/services/userService';
import { useUiStore } from '@/stores/uiStore';

const PAGE_SIZE = 10;

export function UsersPage() {
  const { profile: currentProfile, retryProfile } = useAuth();
  const addToast = useUiStore((state) => state.addToast);

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [roleFilter, setRoleFilter] = React.useState<UserRoleFilter>('all');
  const [sortBy, setSortBy] = React.useState<UserSortOption>('name_asc');
  const [page, setPage] = React.useState(1);

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingUser, setEditingUser] = React.useState<ManagedUserProfile | null>(null);
  const [deletingUser, setDeletingUser] = React.useState<ManagedUserProfile | null>(null);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const usersQuery = useUsersQuery({
    search: debouncedSearch,
    role: roleFilter,
    sortBy,
    page,
    pageSize: PAGE_SIZE,
  });

  const createMutation = useCreateUserMutation();
  const updateMutation = useUpdateUserMutation();
  const deleteMutation = useDeleteUserMutation();

  const items = usersQuery.data?.items ?? [];
  const totalCount = usersQuery.data?.totalCount ?? 0;
  const hasFilters =
    debouncedSearch.length > 0 || roleFilter !== 'all' || sortBy !== 'name_asc';

  function resetFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setRoleFilter('all');
    setSortBy('name_asc');
    setPage(1);
  }

  function openCreateDialog() {
    setEditingUser(null);
    setFormOpen(true);
  }

  function openEditDialog(user: ManagedUserProfile) {
    setEditingUser(user);
    setFormOpen(true);
  }

  function openDeleteDialog(user: ManagedUserProfile) {
    if (user.id === currentProfile?.id) return;
    setDeleteError(null);
    setDeletingUser(user);
  }

  async function handleCreateUser(input: CreateUserFormInput) {
    const created = await createMutation.mutateAsync(input);
    addToast({
      title: 'Pengguna berhasil dibuat',
      description: `Akun "${created.name}" (${created.role === 'admin' ? 'Admin' : 'Kasir'}) siap digunakan.`,
      variant: 'success',
    });
  }

  async function handleUpdateUser(userId: string, input: EditUserFormInput) {
    const updated = await updateMutation.mutateAsync({ userId, input });
    if (userId === currentProfile?.id) {
      void retryProfile();
    }
    addToast({
      title: 'Data pengguna diperbarui',
      description: `Perubahan untuk "${updated.name}" telah disimpan.`,
      variant: 'success',
    });
  }

  async function handleConfirmDelete() {
    if (!deletingUser) return;
    setDeleteError(null);

    try {
      await deleteMutation.mutateAsync(deletingUser.id);
      addToast({
        title: 'Pengguna dihapus',
        description: `Akun "${deletingUser.name}" (${deletingUser.email}) telah dihapus.`,
        variant: 'success',
      });
      if (items.length === 1 && page > 1) {
        setPage((prev) => prev - 1);
      }
      setDeletingUser(null);
    } catch (err) {
      const message =
        err instanceof AppError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Akun pengguna gagal dihapus.';
      setDeleteError(message);
    }
  }

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Pengguna"
        description="Kelola akun Admin dan Kasir secara aman melalui Edge Function manage-users dengan perlindungan Admin terakhir."
        meta={
          !usersQuery.isLoading && !usersQuery.isError ? (
            <span className="tabular-nums">Total {formatNumber(totalCount)} akun terdaftar</span>
          ) : undefined
        }
        actions={
          <Button onClick={openCreateDialog}>
            <Plus className="size-4" aria-hidden="true" />
            <span>Tambah Pengguna</span>
          </Button>
        }
      />

      <Card className="overflow-hidden">
        {/* Search, Role Filter & Sort Toolbar */}
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center">
          <SearchInput
            value={searchInput}
            onChange={setSearchInput}
            label="Cari pengguna berdasarkan nama atau email"
            placeholder="Cari nama atau email pengguna..."
            className="lg:max-w-sm"
          />

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:items-center">
            <select
              aria-label="Filter peran pengguna"
              value={roleFilter}
              onChange={(event) => {
                setRoleFilter(event.target.value as UserRoleFilter);
                setPage(1);
              }}
              className="flex min-h-[44px] sm:min-h-[38px] w-full lg:w-40 rounded-lg border border-border-strong/75 bg-surface px-3 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent"
            >
              <option value="all">Semua peran</option>
              <option value="admin">Admin</option>
              <option value="kasir">Kasir</option>
            </select>

            <select
              aria-label="Urutkan daftar pengguna"
              value={sortBy}
              onChange={(event) => {
                setSortBy(event.target.value as UserSortOption);
                setPage(1);
              }}
              className="flex min-h-[44px] sm:min-h-[38px] w-full lg:w-44 rounded-lg border border-border-strong/75 bg-surface px-3 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent"
            >
              <option value="name_asc">Nama A - Z</option>
              <option value="name_desc">Nama Z - A</option>
              <option value="newest">Terbaru dibuat</option>
              <option value="oldest">Terlama dibuat</option>
            </select>
          </div>

          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={resetFilters}
              className="self-start lg:self-auto"
            >
              Reset filter
            </Button>
          )}
        </div>

        {/* Content States */}
        {usersQuery.isLoading ? (
          <div className="space-y-3 p-4" role="status" aria-label="Memuat daftar pengguna">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 rounded-lg border border-border p-3"
              >
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-4 w-44" />
                  <Skeleton className="h-3 w-56" />
                </div>
                <Skeleton className="h-8 w-24" />
              </div>
            ))}
          </div>
        ) : usersQuery.isError ? (
          <div className="p-4">
            <StateCard
              variant="error"
              title="Daftar pengguna gagal dimuat"
              description={
                usersQuery.error instanceof Error
                  ? usersQuery.error.message
                  : 'Terjadi kendala saat mengambil profil pengguna dari Supabase.'
              }
              actionLabel="Coba Lagi"
              onAction={() => void usersQuery.refetch()}
            />
          </div>
        ) : items.length === 0 ? (
          <div className="p-4">
            <StateCard
              variant="empty"
              title={hasFilters ? 'Pengguna tidak ditemukan' : 'Belum ada pengguna'}
              description={
                hasFilters
                  ? 'Coba ubah pencarian nama/email atau filter peran.'
                  : 'Tambahkan akun Admin atau Kasir baru untuk operasional toko.'
              }
              actionLabel={hasFilters ? 'Reset Filter' : 'Tambah Pengguna'}
              onAction={hasFilters ? resetFilters : openCreateDialog}
            />
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Nama</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead className="w-32">Peran</TableHead>
                    <TableHead className="w-44">Dibuat (WIB)</TableHead>
                    <TableHead className="w-44 text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((user) => {
                    const isSelf = user.id === currentProfile?.id;
                    return (
                      <TableRow key={user.id}>
                        <TableCell>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${
                                user.role === 'admin'
                                  ? 'bg-accent-soft text-accent'
                                  : 'bg-surface-subtle text-ink-muted'
                              }`}
                            >
                              {user.role === 'admin' ? (
                                <ShieldCheck className="size-4" aria-hidden="true" />
                              ) : (
                                <User className="size-4" aria-hidden="true" />
                              )}
                            </span>
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="truncate font-medium text-ink">{user.name}</span>
                              {isSelf && <Badge variant="neutral">Anda</Badge>}
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="text-xs sm:text-sm text-ink-muted">
                          {user.email}
                        </TableCell>

                        <TableCell>
                          <Badge variant={user.role === 'admin' ? 'accent' : 'neutral'}>
                            {user.role === 'admin' ? 'Admin' : 'Kasir'}
                          </Badge>
                        </TableCell>

                        <TableCell className="font-mono text-xs text-ink-muted tabular-nums">
                          {formatJakartaDateTime(user.created_at)}
                        </TableCell>

                        <TableCell>
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openEditDialog(user)}
                              aria-label={`Edit pengguna ${user.name}`}
                            >
                              <Pencil className="size-3.5" aria-hidden="true" />
                              <span>Edit</span>
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={isSelf}
                              title={
                                isSelf
                                  ? 'Akun yang sedang digunakan tidak dapat dihapus'
                                  : `Hapus pengguna ${user.name}`
                              }
                              aria-label={`Hapus pengguna ${user.name}`}
                              onClick={() => openDeleteDialog(user)}
                              className="text-danger hover:bg-danger-soft hover:text-danger"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            {/* Mobile Card List */}
            <ul className="divide-y divide-border md:hidden">
              {items.map((user) => {
                const isSelf = user.id === currentProfile?.id;
                return (
                  <li key={user.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-semibold text-ink">{user.name}</p>
                          {isSelf && <Badge variant="neutral">Anda</Badge>}
                        </div>
                        <p className="mt-0.5 truncate text-xs text-ink-muted">{user.email}</p>
                        <p className="mt-1 font-mono text-[11px] text-ink-muted tabular-nums">
                          Dibuat {formatJakartaDateTime(user.created_at)} WIB
                        </p>
                      </div>
                      <Badge
                        variant={user.role === 'admin' ? 'accent' : 'neutral'}
                        className="shrink-0"
                      >
                        {user.role === 'admin' ? 'Admin' : 'Kasir'}
                      </Badge>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <Button variant="outline" size="sm" onClick={() => openEditDialog(user)}>
                        <Pencil className="size-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isSelf}
                        className="border-danger-border text-danger hover:bg-danger-soft"
                        onClick={() => openDeleteDialog(user)}
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        <span>{isSelf ? 'Akun Aktif' : 'Hapus'}</span>
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>

            <PaginationBar
              page={page}
              pageSize={PAGE_SIZE}
              totalCount={totalCount}
              onPageChange={setPage}
              itemLabel="pengguna"
            />
          </>
        )}
      </Card>

      <UserFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        user={editingUser}
        currentUserId={currentProfile?.id ?? null}
        onCreateUser={handleCreateUser}
        onUpdateUser={handleUpdateUser}
      />

      <ConfirmDialog
        open={Boolean(deletingUser)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setDeletingUser(null);
            setDeleteError(null);
          }
        }}
        title="Hapus Akun Pengguna?"
        description={
          deletingUser
            ? `Akun "${deletingUser.name}" (${deletingUser.email}) akan dihapus permanen dari autentikasi dan profil. Penghapusan akun yang sudah memiliki riwayat transaksi atau merupakan Admin terakhir akan ditolak oleh backend.`
            : ''
        }
        confirmLabel="Hapus Pengguna"
        isPending={deleteMutation.isPending}
        errorMessage={deleteError}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
