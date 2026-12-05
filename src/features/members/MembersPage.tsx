import * as React from 'react';
import { Eye, Pencil, Plus, Trash2, Users } from 'lucide-react';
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
import { MemberDetailDialog } from '@/features/members/MemberDetailDialog';
import { MemberFormDialog } from '@/features/members/MemberFormDialog';
import {
  useCreateMemberMutation,
  useDeleteMemberMutation,
  useMembersQuery,
  useUpdateMemberMutation,
} from '@/features/members/useMembers';
import { AppError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type {
  MemberFormInput,
  MemberSortOption,
  MemberStatusFilter,
  MemberWithOrderCount,
} from '@/services/memberService';
import { useUiStore } from '@/stores/uiStore';

const PAGE_SIZE = 10;

export function MembersPage() {
  const addToast = useUiStore((state) => state.addToast);

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<MemberStatusFilter>('all');
  const [sortBy, setSortBy] = React.useState<MemberSortOption>('name_asc');
  const [page, setPage] = React.useState(1);

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingMember, setEditingMember] = React.useState<MemberWithOrderCount | null>(null);
  const [detailMember, setDetailMember] = React.useState<MemberWithOrderCount | null>(null);
  const [deletingMember, setDeletingMember] = React.useState<MemberWithOrderCount | null>(null);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const membersQuery = useMembersQuery({
    search: debouncedSearch,
    status: statusFilter,
    sortBy,
    page,
    pageSize: PAGE_SIZE,
  });

  const createMutation = useCreateMemberMutation();
  const updateMutation = useUpdateMemberMutation();
  const deleteMutation = useDeleteMemberMutation();

  const items = membersQuery.data?.items ?? [];
  const totalCount = membersQuery.data?.totalCount ?? 0;
  const hasActiveFilters =
    debouncedSearch.length > 0 || statusFilter !== 'all' || sortBy !== 'name_asc';

  function resetFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('all');
    setSortBy('name_asc');
    setPage(1);
  }

  function openCreateDialog() {
    setEditingMember(null);
    setFormOpen(true);
  }

  function openEditDialog(member: MemberWithOrderCount) {
    setEditingMember(member);
    setFormOpen(true);
  }

  function openDeleteDialog(member: MemberWithOrderCount) {
    setDeleteError(null);
    setDeletingMember(member);
  }

  async function handleSaveMember(input: MemberFormInput) {
    if (editingMember) {
      const updated = await updateMutation.mutateAsync({ id: editingMember.id, input });
      addToast({
        title: 'Member diperbarui',
        description: `Data member "${updated.name}" berhasil disimpan.`,
        variant: 'success',
      });
    } else {
      const created = await createMutation.mutateAsync(input);
      addToast({
        title: 'Member ditambahkan',
        description: `"${created.name}" berhasil didaftarkan sebagai member.`,
        variant: 'success',
      });
    }
  }

  async function handleConfirmDelete() {
    if (!deletingMember) return;
    setDeleteError(null);

    try {
      await deleteMutation.mutateAsync(deletingMember.id);
      addToast({
        title: 'Member dihapus',
        description: `Member "${deletingMember.name}" telah dihapus.`,
        variant: 'success',
      });
      if (items.length === 1 && page > 1) {
        setPage((prev) => prev - 1);
      }
      setDeletingMember(null);
    } catch (err) {
      const message =
        err instanceof AppError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Member gagal dihapus.';
      setDeleteError(message);
    }
  }

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Member"
        description="Kelola data pelanggan terdaftar, status keanggotaan aktif/nonaktif, dan pantau riwayat transaksinya."
        meta={
          !membersQuery.isLoading && !membersQuery.isError ? (
            <span className="tabular-nums">Total {formatNumber(totalCount)} member terdaftar</span>
          ) : undefined
        }
        actions={
          <Button onClick={openCreateDialog}>
            <Plus className="size-4" aria-hidden="true" />
            <span>Tambah Member</span>
          </Button>
        }
      />

      <Card className="overflow-hidden">
        {/* Search, Filter & Sort Toolbar */}
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center">
          <SearchInput
            value={searchInput}
            onChange={setSearchInput}
            label="Cari member berdasarkan nama, telepon, atau email"
            placeholder="Cari nama, telepon, atau email..."
            className="lg:max-w-sm"
          />

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:items-center">
            <select
              aria-label="Filter status member"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as MemberStatusFilter);
                setPage(1);
              }}
              className="flex min-h-[44px] sm:min-h-[38px] w-full lg:w-40 rounded-lg border border-border-strong/75 bg-surface px-3 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent"
            >
              <option value="all">Semua status</option>
              <option value="aktif">Aktif</option>
              <option value="nonaktif">Nonaktif</option>
            </select>

            <select
              aria-label="Urutkan daftar member"
              value={sortBy}
              onChange={(event) => {
                setSortBy(event.target.value as MemberSortOption);
                setPage(1);
              }}
              className="flex min-h-[44px] sm:min-h-[38px] w-full lg:w-44 rounded-lg border border-border-strong/75 bg-surface px-3 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent"
            >
              <option value="name_asc">Nama A - Z</option>
              <option value="name_desc">Nama Z - A</option>
              <option value="newest">Terbaru terdaftar</option>
              <option value="oldest">Terlama terdaftar</option>
            </select>
          </div>

          {hasActiveFilters && (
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
        {membersQuery.isLoading ? (
          <div className="space-y-3 p-4" role="status" aria-label="Memuat daftar member">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 rounded-lg border border-border p-3"
              >
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-3 w-36" />
                </div>
                <Skeleton className="h-8 w-24" />
              </div>
            ))}
          </div>
        ) : membersQuery.isError ? (
          <div className="p-4">
            <StateCard
              variant="error"
              title="Daftar member gagal dimuat"
              description={
                membersQuery.error instanceof Error
                  ? membersQuery.error.message
                  : 'Terjadi kendala saat mengambil data member dari Supabase.'
              }
              actionLabel="Coba Lagi"
              onAction={() => void membersQuery.refetch()}
            />
          </div>
        ) : items.length === 0 ? (
          <div className="p-4">
            <StateCard
              variant="empty"
              title={hasActiveFilters ? 'Member tidak ditemukan' : 'Belum ada member terdaftar'}
              description={
                hasActiveFilters
                  ? 'Tidak ada member yang cocok dengan pencarian atau filter yang dipilih.'
                  : 'Tambahkan member pertama agar pelanggan tetap dapat dipilih saat transaksi kasir.'
              }
              actionLabel={hasActiveFilters ? 'Reset Filter' : 'Tambah Member'}
              onAction={hasActiveFilters ? resetFilters : openCreateDialog}
            />
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Member</TableHead>
                    <TableHead className="w-40">Telepon</TableHead>
                    <TableHead className="w-28">Status</TableHead>
                    <TableHead className="w-36">Transaksi</TableHead>
                    <TableHead className="w-52 text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((member) => (
                    <TableRow key={member.id}>
                      <TableCell>
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                            <Users className="size-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => setDetailMember(member)}
                              className="block max-w-xs truncate text-left font-medium text-ink hover:text-accent hover:underline"
                            >
                              {member.name}
                            </button>
                            <p className="mt-0.5 max-w-xs truncate text-xs text-ink-muted">
                              {member.email}
                            </p>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell className="font-mono text-xs sm:text-sm text-ink tabular-nums">
                        {member.phone}
                      </TableCell>

                      <TableCell>
                        <Badge variant={member.status === 'aktif' ? 'success' : 'neutral'}>
                          {member.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </TableCell>

                      <TableCell>
                        <span className="font-mono text-xs text-ink-muted tabular-nums">
                          {formatNumber(member.ordersCount)} transaksi
                        </span>
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDetailMember(member)}
                            aria-label={`Detail member ${member.name}`}
                          >
                            <Eye className="size-3.5" aria-hidden="true" />
                            <span>Detail</span>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEditDialog(member)}
                            aria-label={`Edit member ${member.name}`}
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                            <span>Edit</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openDeleteDialog(member)}
                            aria-label={`Hapus member ${member.name}`}
                            className="text-danger hover:bg-danger-soft hover:text-danger"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Mobile Card List */}
            <ul className="divide-y divide-border md:hidden">
              {items.map((member) => (
                <li key={member.id} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{member.name}</p>
                      <p className="mt-0.5 truncate text-xs text-ink-muted">{member.email}</p>
                    </div>
                    <Badge
                      variant={member.status === 'aktif' ? 'success' : 'neutral'}
                      className="shrink-0"
                    >
                      {member.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                    </Badge>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                    <span className="font-mono text-ink tabular-nums">{member.phone}</span>
                    <span className="font-mono tabular-nums">
                      {formatNumber(member.ordersCount)} transaksi
                    </span>
                  </div>

                  <p className="mt-1.5 line-clamp-2 text-xs text-ink-muted leading-relaxed">
                    {member.address}
                  </p>

                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDetailMember(member)}
                    >
                      <Eye className="size-3.5" aria-hidden="true" />
                      <span>Detail</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openEditDialog(member)}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-danger-border text-danger hover:bg-danger-soft"
                      onClick={() => openDeleteDialog(member)}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      <span>Hapus</span>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>

            <PaginationBar
              page={page}
              pageSize={PAGE_SIZE}
              totalCount={totalCount}
              onPageChange={setPage}
              itemLabel="member"
            />
          </>
        )}
      </Card>

      <MemberFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        member={editingMember}
        onSubmitMember={handleSaveMember}
      />

      <MemberDetailDialog
        member={detailMember}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDetailMember(null);
        }}
        onEdit={openEditDialog}
      />

      <ConfirmDialog
        open={Boolean(deletingMember)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setDeletingMember(null);
            setDeleteError(null);
          }
        }}
        title="Hapus Member?"
        description={
          deletingMember
            ? deletingMember.ordersCount > 0
              ? `Member "${deletingMember.name}" memiliki ${formatNumber(deletingMember.ordersCount)} riwayat transaksi. Database akan menolak penghapusan untuk menjaga integritas data transaksi.`
              : `Data member "${deletingMember.name}" akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.`
            : ''
        }
        confirmLabel="Hapus Member"
        isPending={deleteMutation.isPending}
        errorMessage={deleteError}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
