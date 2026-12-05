import * as React from 'react';
import { Boxes, PackageCheck, PackageX } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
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
import { ReportExportActions } from '@/features/reports/ReportExportActions';
import { useProductReportQuery } from '@/features/reports/useReports';
import { buildProductCsvFilename, buildProductReportCsv, exportToCsv } from '@/lib/csvExport';
import { getJakartaDateKey } from '@/lib/dateRange';
import {
  buildProductExcelFilename,
  buildProductReportWorkbookBuffer,
  downloadXlsxBuffer,
} from '@/lib/excelExport';
import { formatIdr, formatNumber } from '@/lib/format';
import { copyReportToClipboard, formatProductReportForWhatsapp } from '@/lib/whatsappReport';
import type { ProductReportItem } from '@/services/reportService';
import type { ProductStockFilter } from '@/services/productService';
import { useUiStore } from '@/stores/uiStore';

const PAGE_SIZE = 10;

type ProductSortOption =
  | 'name_asc'
  | 'name_desc'
  | 'stock_asc'
  | 'stock_desc'
  | 'value_desc'
  | 'price_desc';

function sortProductItems(items: ProductReportItem[], sortBy: ProductSortOption): ProductReportItem[] {
  const copy = [...items];
  switch (sortBy) {
    case 'name_desc':
      return copy.sort((a, b) => b.name.localeCompare(a.name, 'id'));
    case 'stock_asc':
      return copy.sort((a, b) => a.stock - b.stock || a.name.localeCompare(b.name, 'id'));
    case 'stock_desc':
      return copy.sort((a, b) => b.stock - a.stock || a.name.localeCompare(b.name, 'id'));
    case 'value_desc':
      return copy.sort(
        (a, b) =>
          b.estimatedInventoryValue - a.estimatedInventoryValue ||
          a.name.localeCompare(b.name, 'id'),
      );
    case 'price_desc':
      return copy.sort((a, b) => b.price - a.price || a.name.localeCompare(b.name, 'id'));
    case 'name_asc':
    default:
      return copy.sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }
}

export function ProductReportPage() {
  const addToast = useUiStore((state) => state.addToast);
  const todayWib = React.useMemo(() => getJakartaDateKey(new Date()), []);

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [selectedCategoryId, setSelectedCategoryId] = React.useState<number | null>(null);
  const [stockFilter, setStockFilter] = React.useState<ProductStockFilter>('all');
  const [sortBy, setSortBy] = React.useState<ProductSortOption>('name_asc');
  const [page, setPage] = React.useState(1);
  const [isExporting, setIsExporting] = React.useState(false);
  const [isCopyingWhatsapp, setIsCopyingWhatsapp] = React.useState(false);
  const [copiedRecently, setCopiedRecently] = React.useState(false);
  const copyTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const categoriesQuery = useCategoryOptionsQuery();
  const reportQuery = useProductReportQuery({
    search: debouncedSearch,
    categoryId: selectedCategoryId,
    stockStatus: stockFilter,
  });

  const categoryOptions = categoriesQuery.data ?? [];
  const report = reportQuery.data;

  const sortedItems = React.useMemo(
    () => sortProductItems(report?.items ?? [], sortBy),
    [report?.items, sortBy],
  );

  const totalPages = Math.max(1, Math.ceil(sortedItems.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedItems = React.useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return sortedItems.slice(start, start + PAGE_SIZE);
  }, [sortedItems, currentPage]);

  const hasActiveFilters =
    debouncedSearch.length > 0 || selectedCategoryId !== null || stockFilter !== 'all';

  function resetFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setSelectedCategoryId(null);
    setStockFilter('all');
    setSortBy('name_asc');
    setPage(1);
  }

  function buildFilterSummaryText(): string {
    const parts: string[] = [];
    if (selectedCategoryId !== null) {
      const cat = categoryOptions.find((c) => c.id === selectedCategoryId);
      parts.push(`Kategori: ${cat?.name ?? `#${selectedCategoryId}`}`);
    }
    if (stockFilter === 'available') parts.push('Status stok: Tersedia (> 0)');
    if (stockFilter === 'out_of_stock') parts.push('Status stok: Habis (0)');
    if (debouncedSearch) parts.push(`Pencarian: "${debouncedSearch}"`);
    return parts.length > 0 ? parts.join(' | ') : 'Semua produk dan kategori';
  }

  function handleExportCsv() {
    if (!report || sortedItems.length === 0) return;
    const csv = buildProductReportCsv(sortedItems);
    const filename = buildProductCsvFilename(todayWib);
    exportToCsv(csv, filename);
    const countLabel = formatNumber(sortedItems.length);
    addToast({
      title: 'Laporan CSV diunduh',
      description:
        sortedItems.length >= 100
          ? `Seluruh ${countLabel} produk hasil filter disertakan ke ${filename}.`
          : `${countLabel} produk diekspor ke ${filename}.`,
      variant: 'success',
    });
  }

  async function handleExportExcel() {
    if (!report || sortedItems.length === 0 || isExporting) return;
    setIsExporting(true);
    try {
      const filename = buildProductExcelFilename(todayWib);
      const buffer = await buildProductReportWorkbookBuffer(
        { ...report, items: sortedItems },
        {
          filterSummary: buildFilterSummaryText(),
          dateWib: todayWib,
        },
      );
      downloadXlsxBuffer(buffer, filename);
      const countLabel = formatNumber(sortedItems.length);
      addToast({
        title: 'Laporan Excel diunduh',
        description:
          sortedItems.length >= 100
            ? `Seluruh ${countLabel} produk hasil filter disertakan ke ${filename}.`
            : `${countLabel} produk diekspor ke ${filename}.`,
        variant: 'success',
      });
    } catch (error) {
      addToast({
        title: 'Gagal mengekspor Excel',
        description:
          error instanceof Error ? error.message : 'Terjadi kendala saat membuat file .xlsx.',
        variant: 'danger',
      });
    } finally {
      setIsExporting(false);
    }
  }

  async function handleCopyWhatsapp() {
    if (!report || sortedItems.length === 0 || isCopyingWhatsapp) return;
    setIsCopyingWhatsapp(true);
    try {
      const text = formatProductReportForWhatsapp(
        { ...report, items: sortedItems },
        { filterSummary: buildFilterSummaryText() },
      );
      const result = await copyReportToClipboard(text);
      if (result.ok) {
        setCopiedRecently(true);
        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => setCopiedRecently(false), 2000);
        addToast({
          title: 'Laporan berhasil disalin. Silakan paste ke WhatsApp.',
          description:
            sortedItems.length >= 100
              ? `Seluruh ${formatNumber(sortedItems.length)} produk hasil filter disertakan.`
              : `${formatNumber(sortedItems.length)} produk sesuai filter siap ditempel.`,
          variant: 'success',
        });
      } else {
        addToast({
          title: 'Gagal menyalin laporan',
          description: result.error ?? 'Clipboard tidak tersedia pada browser ini.',
          variant: 'danger',
        });
      }
    } finally {
      setIsCopyingWhatsapp(false);
    }
  }

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Laporan Produk & Persediaan"
        description="Analisis ketersediaan stok per kategori dan estimasi nilai persediaan berdasarkan harga jual aktual di database."
        meta={
          <span className="inline-flex items-center gap-1.5 font-mono text-xs text-ink-muted tabular-nums">
            <Boxes className="size-3.5 text-accent" aria-hidden="true" />
            <span>Posisi stok WIB: {todayWib}</span>
          </span>
        }
        actions={
          <ReportExportActions
            disabled={reportQuery.isLoading || !report || sortedItems.length === 0}
            isExportingExcel={isExporting}
            isCopyingWhatsapp={isCopyingWhatsapp}
            copiedRecently={copiedRecently}
            onExportExcel={() => void handleExportExcel()}
            onExportCsv={handleExportCsv}
            onCopyWhatsapp={() => void handleCopyWhatsapp()}
          />
        }
      />

      {reportQuery.isLoading ? (
        <div className="space-y-4" role="status" aria-label="Memuat laporan produk">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <Skeleton className="h-44 w-full rounded-xl lg:col-span-7" />
            <Skeleton className="h-44 w-full rounded-xl lg:col-span-5" />
          </div>
          <Skeleton className="h-80 w-full rounded-xl" />
        </div>
      ) : reportQuery.isError ? (
        <StateCard
          variant="error"
          title="Laporan produk gagal dimuat"
          description={
            reportQuery.error instanceof Error
              ? reportQuery.error.message
              : 'Terjadi kendala saat mengambil data produk dari Supabase.'
          }
          actionLabel="Coba Lagi"
          onAction={() => void reportQuery.refetch()}
        />
      ) : report ? (
        <>
          {/* Summary Strip (Asymmetric 7/5 layout) */}
          <section
            aria-label="Ringkasan produk dan persediaan"
            className="grid grid-cols-1 gap-4 lg:grid-cols-12"
          >
            <Card className="lg:col-span-7 flex flex-col justify-between p-5 sm:p-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold tracking-[0.02em] text-ink-muted uppercase">
                    Estimasi Nilai Persediaan (Harga Jual)
                  </p>
                  <Badge variant="accent">Harga Jual Aktif</Badge>
                </div>
                <p className="mt-2 font-mono text-[clamp(1.75rem,3vw,2.25rem)] font-bold tracking-[-0.02em] text-ink tabular-nums leading-none">
                  {formatIdr(report.estimatedInventoryValue)}
                </p>
                <p className="mt-2 text-xs text-ink-muted">
                  Estimasi nilai persediaan berdasarkan harga jual saat ini (SUM harga x stok),
                  bukan nilai modal.
                </p>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-4 border-t border-border pt-4">
                <div>
                  <p className="text-xs font-medium text-ink-muted">Total Unit Persediaan</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                    {formatNumber(report.totalStockUnits)} unit
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-ink-muted">Total Kategori Toko</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                    {formatNumber(report.totalCategories)} kategori
                  </p>
                </div>
              </div>
            </Card>

            <Card className="lg:col-span-5 grid grid-cols-1 divide-y divide-border">
              <div className="flex items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                    <Boxes className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-muted">Total Produk (Filter)</p>
                    <p className="text-xs text-ink-muted">Jumlah item katalog tampil</p>
                  </div>
                </div>
                <p className="font-mono text-xl font-bold text-ink tabular-nums">
                  {formatNumber(report.totalProducts)}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success">
                    <PackageCheck className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-muted">Stok Tersedia</p>
                    <p className="text-xs text-ink-muted">Produk dengan stok &gt; 0</p>
                  </div>
                </div>
                <p className="font-mono text-xl font-bold text-success tabular-nums">
                  {formatNumber(report.availableProducts)}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-danger-soft text-danger">
                    <PackageX className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-muted">Stok Habis</p>
                    <p className="text-xs text-ink-muted">Perlu pengisian ulang stok</p>
                  </div>
                </div>
                <p className="font-mono text-xl font-bold text-danger tabular-nums">
                  {formatNumber(report.outOfStockProducts)}
                </p>
              </div>
            </Card>
          </section>

          {/* Filter & Data Table Card */}
          <Card className="overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:flex-wrap lg:items-center">
              <SearchInput
                value={searchInput}
                onChange={setSearchInput}
                label="Cari produk berdasarkan nama atau deskripsi"
                placeholder="Cari nama atau deskripsi produk..."
                className="lg:max-w-xs"
              />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center">
                <select
                  aria-label="Filter kategori produk"
                  value={selectedCategoryId ?? ''}
                  onChange={(event) => {
                    const raw = event.target.value;
                    setSelectedCategoryId(raw ? Number(raw) : null);
                    setPage(1);
                  }}
                  className="flex min-h-[44px] sm:min-h-[38px] w-full lg:w-44 rounded-lg border border-border-strong/75 bg-surface px-3 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent"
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
                  <option value="available">Tersedia (&gt; 0)</option>
                  <option value="out_of_stock">Habis (0)</option>
                </select>

                <select
                  aria-label="Urutkan produk"
                  value={sortBy}
                  onChange={(event) => {
                    setSortBy(event.target.value as ProductSortOption);
                    setPage(1);
                  }}
                  className="flex min-h-[44px] sm:min-h-[38px] w-full lg:w-48 rounded-lg border border-border-strong/75 bg-surface px-3 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent"
                >
                  <option value="name_asc">Nama A - Z</option>
                  <option value="name_desc">Nama Z - A</option>
                  <option value="stock_asc">Stok Terendah</option>
                  <option value="stock_desc">Stok Tertinggi</option>
                  <option value="value_desc">Nilai Persediaan Tertinggi</option>
                  <option value="price_desc">Harga Tertinggi</option>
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

            {sortedItems.length === 0 ? (
              <div className="p-4">
                <StateCard
                  variant="empty"
                  title={
                    hasActiveFilters
                      ? 'Tidak ada produk yang cocok dengan filter'
                      : 'Belum ada produk terdaftar'
                  }
                  description={
                    hasActiveFilters
                      ? 'Ubah kata kunci pencarian, kategori, atau status stok untuk melihat data lain.'
                      : 'Tambahkan produk terlebih dahulu di modul Manajemen Produk.'
                  }
                  actionLabel={hasActiveFilters ? 'Reset Filter' : undefined}
                  onAction={hasActiveFilters ? resetFilters : undefined}
                />
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Nama Produk</TableHead>
                        <TableHead className="w-40">Kategori</TableHead>
                        <TableHead className="w-36 text-right">Harga Jual</TableHead>
                        <TableHead className="w-24 text-right">Stok</TableHead>
                        <TableHead className="w-44 text-right">Estimasi Nilai</TableHead>
                        <TableHead className="w-28 text-right">Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pagedItems.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell className="font-medium text-ink">{item.name}</TableCell>
                          <TableCell className="text-ink-muted">{item.categoryName}</TableCell>
                          <TableCell className="text-right font-mono text-ink tabular-nums">
                            {formatIdr(item.price)}
                          </TableCell>
                          <TableCell className="text-right font-mono font-semibold text-ink tabular-nums">
                            {formatNumber(item.stock)}
                          </TableCell>
                          <TableCell className="text-right font-mono font-semibold text-accent tabular-nums">
                            {formatIdr(item.estimatedInventoryValue)}
                          </TableCell>
                          <TableCell className="text-right">
                            <Badge variant={item.status === 'tersedia' ? 'success' : 'danger'}>
                              {item.status === 'tersedia' ? 'Tersedia' : 'Habis'}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile Cards (Zero Horizontal Overflow) */}
                <ul className="divide-y divide-border md:hidden">
                  {pagedItems.map((item) => (
                    <li key={item.id} className="space-y-2 px-4 py-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">{item.name}</p>
                          <p className="text-xs text-ink-muted">{item.categoryName}</p>
                        </div>
                        <Badge variant={item.status === 'tersedia' ? 'success' : 'danger'}>
                          {item.status === 'tersedia' ? 'Tersedia' : 'Habis'}
                        </Badge>
                      </div>
                      <div className="grid grid-cols-3 gap-2 rounded-lg bg-canvas px-3 py-2 text-xs">
                        <div>
                          <p className="text-ink-muted">Harga</p>
                          <p className="font-mono font-semibold text-ink tabular-nums">
                            {formatIdr(item.price)}
                          </p>
                        </div>
                        <div>
                          <p className="text-ink-muted">Stok</p>
                          <p className="font-mono font-semibold text-ink tabular-nums">
                            {formatNumber(item.stock)} unit
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-ink-muted">Est. Nilai</p>
                          <p className="font-mono font-semibold text-accent tabular-nums">
                            {formatIdr(item.estimatedInventoryValue)}
                          </p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>

                <PaginationBar
                  page={currentPage}
                  pageSize={PAGE_SIZE}
                  totalCount={sortedItems.length}
                  onPageChange={setPage}
                  itemLabel="produk"
                />
              </>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
