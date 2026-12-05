import * as React from 'react';
import { Boxes, Eye, ImageOff, Pencil, Plus, Trash2 } from 'lucide-react';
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
import { useCategoryOptionsQuery } from '@/features/categories/useCategories';
import { AdjustStockDialog } from '@/features/products/AdjustStockDialog';
import { ProductDetailDialog } from '@/features/products/ProductDetailDialog';
import { ProductFormDialog } from '@/features/products/ProductFormDialog';
import {
  useAdjustProductStockMutation,
  useCreateProductMutation,
  useDeleteProductMutation,
  useProductsQuery,
  useUpdateProductMutation,
} from '@/features/products/useProducts';
import { AppError } from '@/lib/errors';
import { formatIdr, formatNumber } from '@/lib/format';
import type {
  ProductCreateInput,
  ProductStockFilter,
  ProductUpdateInput,
  ProductWithCategory,
} from '@/services/productService';
import type { AdjustStockInput } from '@/services/stockService';
import { useUiStore } from '@/stores/uiStore';

const PAGE_SIZE = 10;

export function ProductsPage() {
  const addToast = useUiStore((state) => state.addToast);

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [selectedCategoryId, setSelectedCategoryId] = React.useState<number | null>(null);
  const [stockFilter, setStockFilter] = React.useState<ProductStockFilter>('all');
  const [page, setPage] = React.useState(1);

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingProduct, setEditingProduct] = React.useState<ProductWithCategory | null>(null);
  const [detailProduct, setDetailProduct] = React.useState<ProductWithCategory | null>(null);
  const [stockProduct, setStockProduct] = React.useState<ProductWithCategory | null>(null);
  const [deletingProduct, setDeletingProduct] = React.useState<ProductWithCategory | null>(null);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const categoriesQuery = useCategoryOptionsQuery();
  const productsQuery = useProductsQuery({
    search: debouncedSearch,
    categoryId: selectedCategoryId,
    stockFilter,
    page,
    pageSize: PAGE_SIZE,
  });

  const createMutation = useCreateProductMutation();
  const updateMutation = useUpdateProductMutation();
  const deleteMutation = useDeleteProductMutation();
  const adjustStockMutation = useAdjustProductStockMutation();

  const items = productsQuery.data?.items ?? [];
  const totalCount = productsQuery.data?.totalCount ?? 0;
  const categoryOptions = categoriesQuery.data ?? [];
  const hasActiveFilters =
    debouncedSearch.length > 0 || selectedCategoryId !== null || stockFilter !== 'all';

  function resetFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setSelectedCategoryId(null);
    setStockFilter('all');
    setPage(1);
  }

  function openCreateDialog() {
    setEditingProduct(null);
    setFormOpen(true);
  }

  function openEditDialog(product: ProductWithCategory) {
    setEditingProduct(product);
    setFormOpen(true);
  }

  function openDeleteDialog(product: ProductWithCategory) {
    setDeleteError(null);
    setDeletingProduct(product);
  }

  async function handleCreateProduct(payload: {
    input: ProductCreateInput;
    imageFile: File | null;
  }) {
    const result = await createMutation.mutateAsync(payload);
    if (result.initialStockWarning) {
      addToast({
        title: 'Produk disimpan dengan stok 0',
        description: result.initialStockWarning,
        variant: 'warning',
      });
    } else {
      addToast({
        title: 'Produk ditambahkan',
        description: `"${result.product.name}" berhasil masuk ke katalog.`,
        variant: 'success',
      });
    }
  }

  async function handleUpdateProduct(payload: {
    id: number;
    input: ProductUpdateInput;
    currentImagePath: string | null;
    imageFile: File | null;
    removeImage: boolean;
  }) {
    const updated = await updateMutation.mutateAsync(payload);
    addToast({
      title: 'Produk diperbarui',
      description: `Perubahan pada "${updated.name}" berhasil disimpan.`,
      variant: 'success',
    });
  }

  async function handleAdjustStock(input: AdjustStockInput) {
    const result = await adjustStockMutation.mutateAsync(input);
    addToast({
      title: 'Stok berhasil diperbarui',
      description: `Stok berubah dari ${formatNumber(result.previous_stock)} menjadi ${formatNumber(result.new_stock)} unit.`,
      variant: 'success',
    });
  }

  async function handleConfirmDelete() {
    if (!deletingProduct) return;
    setDeleteError(null);

    try {
      await deleteMutation.mutateAsync({
        id: deletingProduct.id,
        image_path: deletingProduct.image_path,
      });
      addToast({
        title: 'Produk dihapus',
        description: `Produk "${deletingProduct.name}" telah dihapus dari katalog.`,
        variant: 'success',
      });
      if (items.length === 1 && page > 1) {
        setPage((prev) => prev - 1);
      }
      setDeletingProduct(null);
    } catch (err) {
      const message =
        err instanceof AppError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Produk gagal dihapus.';
      setDeleteError(message);
    }
  }

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Produk"
        description="Kelola katalog barang, harga jual, foto produk, dan penyesuaian stok berbasis ledger inventaris."
        meta={
          !productsQuery.isLoading && !productsQuery.isError ? (
            <span className="tabular-nums">Total {formatNumber(totalCount)} produk sesuai filter</span>
          ) : undefined
        }
        actions={
          <Button onClick={openCreateDialog}>
            <Plus className="size-4" aria-hidden="true" />
            <span>Tambah Produk</span>
          </Button>
        }
      />

      <Card className="overflow-hidden">
        {/* Search & Filter Toolbar */}
        <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center">
          <SearchInput
            value={searchInput}
            onChange={setSearchInput}
            label="Cari produk berdasarkan nama atau deskripsi"
            placeholder="Cari nama atau deskripsi produk..."
            className="lg:max-w-sm"
          />

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:items-center">
            <select
              aria-label="Filter kategori produk"
              value={selectedCategoryId ?? ''}
              onChange={(event) => {
                const raw = event.target.value;
                setSelectedCategoryId(raw ? Number(raw) : null);
                setPage(1);
              }}
              className="flex min-h-[44px] sm:min-h-[38px] w-full lg:w-48 rounded-lg border border-border-strong/75 bg-surface px-3 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent"
            >
              <option value="">Semua kategori</option>
              {categoryOptions.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter status stok"
              value={stockFilter}
              onChange={(event) => {
                setStockFilter(event.target.value as ProductStockFilter);
                setPage(1);
              }}
              className="flex min-h-[44px] sm:min-h-[38px] w-full lg:w-44 rounded-lg border border-border-strong/75 bg-surface px-3 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent"
            >
              <option value="all">Semua status stok</option>
              <option value="available">Stok tersedia (&gt; 0)</option>
              <option value="out_of_stock">Stok habis (0)</option>
            </select>
          </div>

          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={resetFilters} className="self-start lg:self-auto">
              Reset filter
            </Button>
          )}
        </div>

        {/* Content States */}
        {productsQuery.isLoading ? (
          <div className="space-y-3 p-4" role="status" aria-label="Memuat daftar produk">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 rounded-lg border border-border p-3"
              >
                <div className="flex items-center gap-3 flex-1">
                  <Skeleton className="size-11 rounded-lg shrink-0" />
                  <div className="space-y-2 flex-1">
                    <Skeleton className="h-4 w-48" />
                    <Skeleton className="h-3 w-32" />
                  </div>
                </div>
                <Skeleton className="h-8 w-24" />
              </div>
            ))}
          </div>
        ) : productsQuery.isError ? (
          <div className="p-4">
            <StateCard
              variant="error"
              title="Daftar produk gagal dimuat"
              description={
                productsQuery.error instanceof Error
                  ? productsQuery.error.message
                  : 'Terjadi kendala saat mengambil katalog produk dari Supabase.'
              }
              actionLabel="Coba Lagi"
              onAction={() => void productsQuery.refetch()}
            />
          </div>
        ) : items.length === 0 ? (
          <div className="p-4">
            <StateCard
              variant="empty"
              title={hasActiveFilters ? 'Produk tidak ditemukan' : 'Belum ada produk'}
              description={
                hasActiveFilters
                  ? 'Tidak ada produk yang cocok dengan pencarian atau filter yang dipilih.'
                  : 'Tambahkan produk pertama untuk mulai membangun katalog penjualan.'
              }
              actionLabel={hasActiveFilters ? 'Reset Filter' : 'Tambah Produk'}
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
                    <TableHead>Produk</TableHead>
                    <TableHead className="w-40">Kategori</TableHead>
                    <TableHead className="w-36 text-right">Harga Jual</TableHead>
                    <TableHead className="w-36">Stok</TableHead>
                    <TableHead className="w-60 text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((product) => (
                    <TableRow key={product.id}>
                      <TableCell>
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-canvas">
                            {product.imageUrl ? (
                              <img
                                src={product.imageUrl}
                                alt={product.name}
                                loading="lazy"
                                className="size-full object-cover"
                              />
                            ) : (
                              <ImageOff className="size-4 text-ink-muted" aria-hidden="true" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => setDetailProduct(product)}
                              className="block max-w-xs truncate text-left font-medium text-ink hover:text-accent hover:underline"
                            >
                              {product.name}
                            </button>
                            {product.description.trim() && (
                              <p className="mt-0.5 max-w-xs truncate text-xs text-ink-muted">
                                {product.description}
                              </p>
                            )}
                          </div>
                        </div>
                      </TableCell>

                      <TableCell>
                        <Badge variant="neutral">{product.categoryName}</Badge>
                      </TableCell>

                      <TableCell className="text-right font-mono font-semibold text-ink tabular-nums">
                        {formatIdr(product.price)}
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-medium text-ink tabular-nums">
                            {formatNumber(product.stock)}
                          </span>
                          <Badge variant={product.stock > 0 ? 'success' : 'danger'}>
                            {product.stock > 0 ? 'Tersedia' : 'Habis'}
                          </Badge>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDetailProduct(product)}
                            aria-label={`Detail produk ${product.name}`}
                          >
                            <Eye className="size-3.5" aria-hidden="true" />
                            <span>Detail</span>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setStockProduct(product)}
                            aria-label={`Sesuaikan stok ${product.name}`}
                          >
                            <Boxes className="size-3.5" aria-hidden="true" />
                            <span>Stok</span>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEditDialog(product)}
                            aria-label={`Edit produk ${product.name}`}
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                            <span>Edit</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openDeleteDialog(product)}
                            aria-label={`Hapus produk ${product.name}`}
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
              {items.map((product) => (
                <li key={product.id} className="p-4">
                  <div className="flex items-start gap-3">
                    <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-canvas">
                      {product.imageUrl ? (
                        <img
                          src={product.imageUrl}
                          alt={product.name}
                          loading="lazy"
                          className="size-full object-cover"
                        />
                      ) : (
                        <ImageOff className="size-5 text-ink-muted" aria-hidden="true" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-ink">{product.name}</p>
                        <Badge
                          variant={product.stock > 0 ? 'success' : 'danger'}
                          className="shrink-0"
                        >
                          {product.stock > 0 ? `${formatNumber(product.stock)} unit` : 'Habis'}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-ink-muted">{product.categoryName}</p>
                      <p className="mt-1.5 font-mono text-sm font-semibold text-ink tabular-nums">
                        {formatIdr(product.price)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDetailProduct(product)}
                    >
                      <Eye className="size-3.5" aria-hidden="true" />
                      <span>Detail</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setStockProduct(product)}
                    >
                      <Boxes className="size-3.5" aria-hidden="true" />
                      <span>Stok</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openEditDialog(product)}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-danger-border text-danger hover:bg-danger-soft"
                      onClick={() => openDeleteDialog(product)}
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
              itemLabel="produk"
            />
          </>
        )}
      </Card>

      <ProductFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        product={editingProduct}
        categories={categoryOptions}
        categoriesLoading={categoriesQuery.isLoading}
        onCreateProduct={handleCreateProduct}
        onUpdateProduct={handleUpdateProduct}
      />

      <ProductDetailDialog
        product={detailProduct}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDetailProduct(null);
        }}
        onEdit={openEditDialog}
        onAdjustStock={(prod) => setStockProduct(prod)}
      />

      <AdjustStockDialog
        product={stockProduct}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setStockProduct(null);
        }}
        onSubmitAdjustment={handleAdjustStock}
      />

      <ConfirmDialog
        open={Boolean(deletingProduct)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setDeletingProduct(null);
            setDeleteError(null);
          }
        }}
        title="Hapus Produk?"
        description={
          deletingProduct
            ? `Produk "${deletingProduct.name}" akan dihapus permanen. Produk yang sudah tercatat pada riwayat transaksi atau pergerakan stok akan ditolak oleh database.`
            : ''
        }
        confirmLabel="Hapus Produk"
        isPending={deleteMutation.isPending}
        errorMessage={deleteError}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
