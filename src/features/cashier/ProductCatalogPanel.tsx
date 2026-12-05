import { Check, ImageOff, Plus } from 'lucide-react';
import { PaginationBar } from '@/components/shared/PaginationBar';
import { StateCard } from '@/components/shared/StateCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SearchInput } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatIdr, formatNumber } from '@/lib/format';
import type { CategoryRow } from '@/services/categoryService';
import type { ProductWithCategory } from '@/services/productService';
import { cn } from '@/lib/utils';

interface ProductCatalogPanelProps {
  search: string;
  onSearchChange: (value: string) => void;
  selectedCategoryId: number | null;
  onCategoryChange: (categoryId: number | null) => void;
  categories: Array<Pick<CategoryRow, 'id' | 'name'>>;
  products: ProductWithCategory[];
  totalCount: number;
  page: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  onRetry: () => void;
  onResetFilters: () => void;
  cartQuantities: Map<number, number>;
  isLocked: boolean;
  onAddProduct: (product: ProductWithCategory) => void;
}

export function ProductCatalogPanel({
  search,
  onSearchChange,
  selectedCategoryId,
  onCategoryChange,
  categories,
  products,
  totalCount,
  page,
  pageSize,
  onPageChange,
  isLoading,
  isError,
  errorMessage,
  onRetry,
  onResetFilters,
  cartQuantities,
  isLocked,
  onAddProduct,
}: ProductCatalogPanelProps) {
  const hasFilters = search.trim().length > 0 || selectedCategoryId !== null;

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-border p-4 sm:flex-row sm:items-center">
        <SearchInput
          value={search}
          onChange={onSearchChange}
          label="Cari produk di katalog kasir"
          placeholder="Cari nama produk..."
          className="sm:flex-1"
        />

        <select
          aria-label="Filter kategori produk POS"
          value={selectedCategoryId ?? ''}
          onChange={(event) => {
            const raw = event.target.value;
            onCategoryChange(raw ? Number(raw) : null);
          }}
          className="flex min-h-[44px] sm:min-h-[38px] w-full sm:w-48 rounded-lg border border-border-strong/75 bg-surface px-3 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent"
        >
          <option value="">Semua kategori</option>
          {categories.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>

        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={onResetFilters} className="self-start sm:self-auto">
            Reset
          </Button>
        )}
      </div>

      {isLoading ? (
        <div
          className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3"
          role="status"
          aria-label="Memuat katalog produk"
        >
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="rounded-lg border border-border p-3 space-y-3">
              <Skeleton className="h-28 w-full rounded-md" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-9 w-full rounded-lg" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <div className="p-4">
          <StateCard
            variant="error"
            title="Katalog produk gagal dimuat"
            description={errorMessage ?? 'Terjadi kendala saat mengambil daftar produk.'}
            actionLabel="Coba Lagi"
            onAction={onRetry}
          />
        </div>
      ) : products.length === 0 ? (
        <div className="p-4">
          <StateCard
            variant="empty"
            title={hasFilters ? 'Produk tidak ditemukan' : 'Katalog produk masih kosong'}
            description={
              hasFilters
                ? 'Coba kata kunci atau kategori lain untuk menemukan produk.'
                : 'Belum ada produk yang tersedia di toko untuk dijual.'
            }
            actionLabel={hasFilters ? 'Reset Filter' : undefined}
            onAction={hasFilters ? onResetFilters : undefined}
          />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {products.map((product) => {
              const inCartQty = cartQuantities.get(product.id) ?? 0;
              const isOutOfStock = product.stock <= 0;
              const isMaxReached = !isOutOfStock && inCartQty >= product.stock;
              const disabled = isOutOfStock || isMaxReached || isLocked;

              return (
                <article
                  key={product.id}
                  className={cn(
                    'flex flex-col justify-between rounded-xl border bg-surface p-3 transition-colors duration-150',
                    inCartQty > 0 ? 'border-accent-border bg-accent-soft/20' : 'border-border',
                    isOutOfStock && 'opacity-70',
                  )}
                >
                  <div>
                    <div className="relative flex h-28 items-center justify-center overflow-hidden rounded-lg border border-border bg-canvas">
                      {product.imageUrl ? (
                        <img
                          src={product.imageUrl}
                          alt={product.name}
                          loading="lazy"
                          className="size-full object-cover"
                        />
                      ) : (
                        <ImageOff className="size-6 text-ink-muted" aria-hidden="true" />
                      )}

                      {inCartQty > 0 && (
                        <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-accent px-2 py-0.5 font-mono text-[11px] font-semibold text-white tabular-nums">
                          <Check className="size-3" aria-hidden="true" />
                          {formatNumber(inCartQty)}
                        </span>
                      )}
                    </div>

                    <div className="mt-2.5 flex items-start justify-between gap-2">
                      <h3 className="line-clamp-2 text-sm font-semibold text-ink leading-snug">
                        {product.name}
                      </h3>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <Badge variant="neutral" className="max-w-[130px] truncate">
                        {product.categoryName}
                      </Badge>
                      <Badge
                        variant={isOutOfStock ? 'danger' : 'success'}
                        className="shrink-0 font-mono tabular-nums"
                      >
                        {isOutOfStock ? 'Habis' : `Stok ${formatNumber(product.stock)}`}
                      </Badge>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2.5">
                    <span className="font-mono text-sm font-bold text-ink tabular-nums">
                      {formatIdr(product.price)}
                    </span>
                    <Button
                      size="sm"
                      variant={inCartQty > 0 ? 'secondary' : 'primary'}
                      disabled={disabled}
                      onClick={() => onAddProduct(product)}
                      aria-label={`Tambah ${product.name} ke keranjang`}
                    >
                      <Plus className="size-3.5" aria-hidden="true" />
                      <span>
                        {isOutOfStock ? 'Habis' : isMaxReached ? 'Maks' : 'Tambah'}
                      </span>
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>

          <PaginationBar
            page={page}
            pageSize={pageSize}
            totalCount={totalCount}
            onPageChange={onPageChange}
            itemLabel="produk"
          />
        </>
      )}
    </Card>
  );
}
