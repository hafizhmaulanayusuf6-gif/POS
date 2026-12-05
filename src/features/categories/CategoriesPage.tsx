import * as React from 'react';
import { Pencil, Plus, Tag, Trash2 } from 'lucide-react';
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
import { CategoryFormDialog } from '@/features/categories/CategoryFormDialog';
import {
  useCategoriesQuery,
  useCreateCategoryMutation,
  useDeleteCategoryMutation,
  useUpdateCategoryMutation,
} from '@/features/categories/useCategories';
import { AppError } from '@/lib/errors';
import { formatJakartaDateTime, formatNumber } from '@/lib/format';
import type { CategoryFormInput, CategoryWithProductCount } from '@/services/categoryService';
import { useUiStore } from '@/stores/uiStore';

const PAGE_SIZE = 10;

export function CategoriesPage() {
  const addToast = useUiStore((state) => state.addToast);

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [page, setPage] = React.useState(1);

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingCategory, setEditingCategory] = React.useState<CategoryWithProductCount | null>(
    null,
  );
  const [deletingCategory, setDeletingCategory] = React.useState<CategoryWithProductCount | null>(
    null,
  );
  const [deleteError, setDeleteError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const categoriesQuery = useCategoriesQuery({
    search: debouncedSearch,
    page,
    pageSize: PAGE_SIZE,
  });
  const createMutation = useCreateCategoryMutation();
  const updateMutation = useUpdateCategoryMutation();
  const deleteMutation = useDeleteCategoryMutation();

  const items = categoriesQuery.data?.items ?? [];
  const totalCount = categoriesQuery.data?.totalCount ?? 0;

  function openCreateDialog() {
    setEditingCategory(null);
    setFormOpen(true);
  }

  function openEditDialog(category: CategoryWithProductCount) {
    setEditingCategory(category);
    setFormOpen(true);
  }

  function openDeleteDialog(category: CategoryWithProductCount) {
    setDeleteError(null);
    setDeletingCategory(category);
  }

  async function handleSaveCategory(input: CategoryFormInput) {
    if (editingCategory) {
      await updateMutation.mutateAsync({ id: editingCategory.id, input });
      addToast({
        title: 'Kategori diperbarui',
        description: `Kategori "${input.name}" berhasil disimpan.`,
        variant: 'success',
      });
    } else {
      await createMutation.mutateAsync(input);
      addToast({
        title: 'Kategori ditambahkan',
        description: `Kategori "${input.name}" siap digunakan pada produk.`,
        variant: 'success',
      });
    }
  }

  async function handleConfirmDelete() {
    if (!deletingCategory) return;
    setDeleteError(null);

    try {
      await deleteMutation.mutateAsync(deletingCategory.id);
      addToast({
        title: 'Kategori dihapus',
        description: `Kategori "${deletingCategory.name}" telah dihapus.`,
        variant: 'success',
      });
      if (items.length === 1 && page > 1) {
        setPage((prev) => prev - 1);
      }
      setDeletingCategory(null);
    } catch (err) {
      const message =
        err instanceof AppError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Kategori gagal dihapus.';
      setDeleteError(message);
    }
  }

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Kategori Produk"
        description="Kelola daftar kategori untuk mengelompokkan katalog barang toko secara rapi."
        meta={
          !categoriesQuery.isLoading && !categoriesQuery.isError ? (
            <span className="tabular-nums">Total {formatNumber(totalCount)} kategori terdaftar</span>
          ) : undefined
        }
        actions={
          <Button onClick={openCreateDialog}>
            <Plus className="size-4" aria-hidden="true" />
            <span>Tambah Kategori</span>
          </Button>
        }
      />

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center sm:justify-between">
          <SearchInput
            value={searchInput}
            onChange={setSearchInput}
            label="Cari kategori produk"
            placeholder="Cari nama kategori..."
            className="sm:max-w-sm"
          />
          {debouncedSearch && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchInput('');
                setDebouncedSearch('');
                setPage(1);
              }}
            >
              Reset pencarian
            </Button>
          )}
        </div>

        {categoriesQuery.isLoading ? (
          <div className="space-y-3 p-4" role="status" aria-label="Memuat daftar kategori">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 rounded-lg border border-border p-3"
              >
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-4 w-44" />
                  <Skeleton className="h-3 w-28" />
                </div>
                <Skeleton className="h-8 w-20" />
              </div>
            ))}
          </div>
        ) : categoriesQuery.isError ? (
          <div className="p-4">
            <StateCard
              variant="error"
              title="Daftar kategori gagal dimuat"
              description={
                categoriesQuery.error instanceof Error
                  ? categoriesQuery.error.message
                  : 'Terjadi kendala saat mengambil data kategori dari Supabase.'
              }
              actionLabel="Coba Lagi"
              onAction={() => void categoriesQuery.refetch()}
            />
          </div>
        ) : items.length === 0 ? (
          <div className="p-4">
            <StateCard
              variant="empty"
              title={debouncedSearch ? 'Kategori tidak ditemukan' : 'Belum ada kategori'}
              description={
                debouncedSearch
                  ? `Tidak ada kategori yang cocok dengan "${debouncedSearch}".`
                  : 'Tambahkan kategori pertama agar produk toko dapat dikelompokkan.'
              }
              actionLabel={debouncedSearch ? 'Hapus Pencarian' : 'Tambah Kategori'}
              onAction={() => {
                if (debouncedSearch) {
                  setSearchInput('');
                  setDebouncedSearch('');
                  setPage(1);
                } else {
                  openCreateDialog();
                }
              }}
            />
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Nama Kategori</TableHead>
                    <TableHead className="w-40">Jumlah Produk</TableHead>
                    <TableHead className="w-48">Diperbarui (WIB)</TableHead>
                    <TableHead className="w-40 text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((category) => (
                    <TableRow key={category.id}>
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                            <Tag className="size-4" aria-hidden="true" />
                          </span>
                          <span className="font-medium text-ink">{category.name}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={category.productCount > 0 ? 'accent' : 'neutral'}
                          className="font-mono tabular-nums"
                        >
                          {formatNumber(category.productCount)} produk
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-ink-muted tabular-nums">
                        {formatJakartaDateTime(category.updated_at)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEditDialog(category)}
                            aria-label={`Edit kategori ${category.name}`}
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                            <span>Edit</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openDeleteDialog(category)}
                            aria-label={`Hapus kategori ${category.name}`}
                            className="text-danger hover:bg-danger-soft hover:text-danger"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                            <span>Hapus</span>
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
              {items.map((category) => (
                <li key={category.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-ink">{category.name}</p>
                      <p className="mt-1 font-mono text-xs text-ink-muted tabular-nums">
                        Diperbarui {formatJakartaDateTime(category.updated_at)}
                      </p>
                    </div>
                    <Badge
                      variant={category.productCount > 0 ? 'accent' : 'neutral'}
                      className="shrink-0 font-mono tabular-nums"
                    >
                      {formatNumber(category.productCount)} produk
                    </Badge>
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => openEditDialog(category)}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1 border-danger-border text-danger hover:bg-danger-soft"
                      onClick={() => openDeleteDialog(category)}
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
              itemLabel="kategori"
            />
          </>
        )}
      </Card>

      <CategoryFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        category={editingCategory}
        onSubmitCategory={handleSaveCategory}
      />

      <ConfirmDialog
        open={Boolean(deletingCategory)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setDeletingCategory(null);
            setDeleteError(null);
          }
        }}
        title="Hapus Kategori?"
        description={
          deletingCategory
            ? deletingCategory.productCount > 0
              ? `Kategori "${deletingCategory.name}" masih digunakan oleh ${formatNumber(deletingCategory.productCount)} produk. Database akan menolak penghapusan selama masih ada produk pada kategori ini.`
              : `Kategori "${deletingCategory.name}" akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.`
            : ''
        }
        confirmLabel="Hapus Kategori"
        isPending={deleteMutation.isPending}
        errorMessage={deleteError}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
