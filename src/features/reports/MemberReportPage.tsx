import * as React from 'react';
import {
  CalendarDays,
  Eye,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { PaginationBar } from '@/components/shared/PaginationBar';
import { StateCard } from '@/components/shared/StateCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, SearchInput } from '@/components/ui/input';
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
import { ReportExportActions } from '@/features/reports/ReportExportActions';
import { useMemberReportQuery } from '@/features/reports/useReports';
import { buildMemberCsvFilename, buildMemberReportCsv, exportToCsv } from '@/lib/csvExport';
import {
  getJakartaDateKey,
  resolveJakartaPeriod,
  type ReportPeriodPreset,
} from '@/lib/dateRange';
import {
  buildMemberExcelFilename,
  buildMemberReportWorkbookBuffer,
  downloadXlsxBuffer,
} from '@/lib/excelExport';
import { formatIdr, formatJakartaDateTime, formatNumber } from '@/lib/format';
import { copyReportToClipboard, formatMemberReportForWhatsapp } from '@/lib/whatsappReport';
import type { MemberWithOrderCount } from '@/services/memberService';
import type { MemberReportItem } from '@/services/reportService';
import { useUiStore } from '@/stores/uiStore';
import type { MemberStatus } from '@/types/database.types';

const PAGE_SIZE = 10;

const PRESET_OPTIONS: Array<{ value: ReportPeriodPreset; label: string }> = [
  { value: 'today', label: 'Hari ini' },
  { value: 'last7days', label: '7 hari terakhir' },
  { value: 'thisMonth', label: 'Bulan ini' },
  { value: 'custom', label: 'Rentang kustom' },
];

type MemberSortOption = 'spending_desc' | 'transactions_desc' | 'last_tx_desc' | 'name_asc';

function sortMemberItems(items: MemberReportItem[], sortBy: MemberSortOption): MemberReportItem[] {
  const copy = [...items];
  switch (sortBy) {
    case 'transactions_desc':
      return copy.sort(
        (a, b) =>
          b.totalTransactions - a.totalTransactions ||
          b.totalSpending - a.totalSpending ||
          a.name.localeCompare(b.name, 'id'),
      );
    case 'last_tx_desc':
      return copy.sort((a, b) => {
        if (a.lastTransactionAt && b.lastTransactionAt) {
          return b.lastTransactionAt.localeCompare(a.lastTransactionAt);
        }
        if (a.lastTransactionAt) return -1;
        if (b.lastTransactionAt) return 1;
        return a.name.localeCompare(b.name, 'id');
      });
    case 'name_asc':
      return copy.sort((a, b) => a.name.localeCompare(b.name, 'id'));
    case 'spending_desc':
    default:
      return copy.sort(
        (a, b) =>
          b.totalSpending - a.totalSpending ||
          b.totalTransactions - a.totalTransactions ||
          a.name.localeCompare(b.name, 'id'),
      );
  }
}

function toMemberWithOrderCount(item: MemberReportItem): MemberWithOrderCount {
  return {
    id: item.id,
    name: item.name,
    phone: item.phone,
    email: item.email,
    address: item.address,
    status: item.status,
    created_at: item.created_at,
    updated_at: item.updated_at,
    ordersCount: item.totalTransactions,
  };
}

export function MemberReportPage() {
  const addToast = useUiStore((state) => state.addToast);
  const todayWib = React.useMemo(() => getJakartaDateKey(new Date()), []);

  const [preset, setPreset] = React.useState<ReportPeriodPreset>('thisMonth');
  const [customStart, setCustomStart] = React.useState(todayWib);
  const [customEnd, setCustomEnd] = React.useState(todayWib);

  const [searchInput, setSearchInput] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'all' | MemberStatus>('all');
  const [sortBy, setSortBy] = React.useState<MemberSortOption>('spending_desc');
  const [page, setPage] = React.useState(1);
  const [detailMember, setDetailMember] = React.useState<MemberWithOrderCount | null>(null);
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

  const activeRange = React.useMemo(
    () =>
      resolveJakartaPeriod(
        preset,
        preset === 'custom' ? { startDate: customStart, endDate: customEnd } : undefined,
      ),
    [preset, customStart, customEnd],
  );

  const reportQuery = useMemberReportQuery({
    search: debouncedSearch,
    status: statusFilter,
    range: activeRange,
  });

  const report = reportQuery.data;

  const sortedItems = React.useMemo(
    () => sortMemberItems(report?.items ?? [], sortBy),
    [report?.items, sortBy],
  );

  const totalPages = Math.max(1, Math.ceil(sortedItems.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedItems = React.useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return sortedItems.slice(start, start + PAGE_SIZE);
  }, [sortedItems, currentPage]);

  const hasActiveFilters = debouncedSearch.length > 0 || statusFilter !== 'all';

  function resetFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setStatusFilter('all');
    setSortBy('spending_desc');
    setPage(1);
  }

  function buildFilterSummaryText(): string {
    const parts: string[] = [];
    if (statusFilter === 'aktif') parts.push('Status: Aktif');
    if (statusFilter === 'nonaktif') parts.push('Status: Nonaktif');
    if (debouncedSearch) parts.push(`Pencarian: "${debouncedSearch}"`);
    return parts.length > 0 ? parts.join(' | ') : 'Semua status member';
  }

  function handleExportCsv() {
    if (!report || sortedItems.length === 0) return;
    const csv = buildMemberReportCsv(sortedItems);
    const filename = buildMemberCsvFilename(todayWib);
    exportToCsv(csv, filename);
    const countLabel = formatNumber(sortedItems.length);
    addToast({
      title: 'Laporan CSV diunduh',
      description:
        sortedItems.length >= 100
          ? `Seluruh ${countLabel} data member hasil filter disertakan ke ${filename}.`
          : `${countLabel} data member diekspor ke ${filename}.`,
      variant: 'success',
    });
  }

  async function handleExportExcel() {
    if (!report || sortedItems.length === 0 || isExporting) return;
    setIsExporting(true);
    try {
      const filename = buildMemberExcelFilename(report.range.startDate, report.range.endDate);
      const buffer = await buildMemberReportWorkbookBuffer(
        { ...report, items: sortedItems },
        { filterSummary: buildFilterSummaryText() },
      );
      downloadXlsxBuffer(buffer, filename);
      const countLabel = formatNumber(sortedItems.length);
      addToast({
        title: 'Laporan Excel diunduh',
        description:
          sortedItems.length >= 100
            ? `Seluruh ${countLabel} data member hasil filter disertakan ke ${filename}.`
            : `${countLabel} data member diekspor ke ${filename}.`,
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
      const text = formatMemberReportForWhatsapp(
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
              ? `Seluruh ${formatNumber(sortedItems.length)} data member hasil filter disertakan.`
              : `${formatNumber(sortedItems.length)} data member sesuai filter siap ditempel.`,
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
        title="Laporan Member"
        description="Analisis aktivitas transaksi, total belanja, dan rata-rata nilai transaksi pelanggan terdaftar berdasarkan snapshot historis."
        meta={
          <span className="inline-flex items-center gap-1.5 font-mono text-xs text-ink-muted tabular-nums">
            <CalendarDays className="size-3.5 text-accent" aria-hidden="true" />
            <span>
              Periode WIB: {activeRange.startDate} s.d. {activeRange.endDate}
            </span>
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

      {/* Period Filter Bar */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="group"
            aria-label="Pilih periode laporan member"
            className="flex flex-wrap items-center gap-1.5"
          >
            {PRESET_OPTIONS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => {
                  setPreset(item.value);
                  setPage(1);
                }}
                aria-pressed={preset === item.value}
                className={`min-h-[38px] rounded-lg px-3 text-xs sm:text-sm font-medium transition-colors ${
                  preset === item.value
                    ? 'bg-accent text-white'
                    : 'border border-border bg-surface text-ink hover:bg-surface-subtle'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="member-report-start"
                  className="w-14 shrink-0 text-xs font-medium text-ink-muted sm:w-auto"
                >
                  Dari
                </label>
                <Input
                  id="member-report-start"
                  type="date"
                  value={customStart}
                  max={customEnd}
                  onChange={(event) => {
                    setCustomStart(event.target.value);
                    setPage(1);
                  }}
                  className="min-w-0 flex-1 sm:w-40 sm:flex-none sm:min-h-[38px] text-xs sm:text-sm"
                />
              </div>
              <div className="flex items-center gap-2">
                <label
                  htmlFor="member-report-end"
                  className="w-14 shrink-0 text-xs font-medium text-ink-muted sm:w-auto"
                >
                  Sampai
                </label>
                <Input
                  id="member-report-end"
                  type="date"
                  value={customEnd}
                  min={customStart}
                  onChange={(event) => {
                    setCustomEnd(event.target.value);
                    setPage(1);
                  }}
                  className="min-w-0 flex-1 sm:w-40 sm:flex-none sm:min-h-[38px] text-xs sm:text-sm"
                />
              </div>
            </div>
          )}
        </div>
      </Card>

      {reportQuery.isLoading ? (
        <div className="space-y-4" role="status" aria-label="Memuat laporan member">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <Skeleton className="h-44 w-full rounded-xl lg:col-span-7" />
            <Skeleton className="h-44 w-full rounded-xl lg:col-span-5" />
          </div>
          <Skeleton className="h-80 w-full rounded-xl" />
        </div>
      ) : reportQuery.isError ? (
        <StateCard
          variant="error"
          title="Laporan member gagal dimuat"
          description={
            reportQuery.error instanceof Error
              ? reportQuery.error.message
              : 'Terjadi kendala saat mengambil data member dari Supabase.'
          }
          actionLabel="Coba Lagi"
          onAction={() => void reportQuery.refetch()}
        />
      ) : report ? (
        <>
          {/* Summary Strip (Asymmetric 7/5 layout) */}
          <section
            aria-label="Ringkasan aktivitas member"
            className="grid grid-cols-1 gap-4 lg:grid-cols-12"
          >
            <Card className="lg:col-span-7 flex flex-col justify-between p-5 sm:p-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold tracking-[0.02em] text-ink-muted uppercase">
                    Total Nominal Belanja Member
                  </p>
                  <Badge variant="accent">Snapshot Historis</Badge>
                </div>
                <p className="mt-2 font-mono text-[clamp(1.75rem,3vw,2.25rem)] font-bold tracking-[-0.02em] text-ink tabular-nums leading-none">
                  {formatIdr(report.totalMemberSpending)}
                </p>
                <p className="mt-2 text-xs text-ink-muted">
                  Akumulasi nilai transaksi member pada periode WIB terpilih berdasarkan snapshot
                  item saat transaksi terjadi.
                </p>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-4 border-t border-border pt-4">
                <div>
                  <p className="text-xs font-medium text-ink-muted">Total Transaksi Member</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                    {formatNumber(report.totalMemberTransactions)} transaksi
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-ink-muted">Member Bertransaksi</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                    {formatNumber(report.membersWithTransactions)} member
                  </p>
                </div>
              </div>
            </Card>

            <Card className="lg:col-span-5 grid grid-cols-1 divide-y divide-border">
              <div className="flex items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                    <Users className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-muted">Total Member (Filter)</p>
                    <p className="text-xs text-ink-muted">Pelanggan terdaftar tampil</p>
                  </div>
                </div>
                <p className="font-mono text-xl font-bold text-ink tabular-nums">
                  {formatNumber(report.totalMembers)}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-success-soft text-success">
                    <UserCheck className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-muted">Member Aktif</p>
                    <p className="text-xs text-ink-muted">Tersedia di pilihan Kasir</p>
                  </div>
                </div>
                <p className="font-mono text-xl font-bold text-success tabular-nums">
                  {formatNumber(report.activeMembers)}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-ink-muted">
                    <UserMinus className="size-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-muted">Member Nonaktif</p>
                    <p className="text-xs text-ink-muted">Status keanggotaan nonaktif</p>
                  </div>
                </div>
                <p className="font-mono text-xl font-bold text-ink-muted tabular-nums">
                  {formatNumber(report.inactiveMembers)}
                </p>
              </div>
            </Card>
          </section>

          {/* Filter & Member Table Card */}
          <Card className="overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:flex-wrap lg:items-center">
              <SearchInput
                value={searchInput}
                onChange={setSearchInput}
                label="Cari member berdasarkan nama, nomor telepon, atau email"
                placeholder="Cari nama, nomor telepon, atau email..."
                className="lg:max-w-xs"
              />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:items-center">
                <select
                  aria-label="Filter status member"
                  value={statusFilter}
                  onChange={(event) => {
                    setStatusFilter(event.target.value as 'all' | MemberStatus);
                    setPage(1);
                  }}
                  className="flex min-h-[44px] sm:min-h-[38px] w-full lg:w-44 rounded-lg border border-border-strong/75 bg-surface px-3 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent"
                >
                  <option value="all">Semua status</option>
                  <option value="aktif">Aktif</option>
                  <option value="nonaktif">Nonaktif</option>
                </select>

                <select
                  aria-label="Urutkan member"
                  value={sortBy}
                  onChange={(event) => {
                    setSortBy(event.target.value as MemberSortOption);
                    setPage(1);
                  }}
                  className="flex min-h-[44px] sm:min-h-[38px] w-full lg:w-52 rounded-lg border border-border-strong/75 bg-surface px-3 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent"
                >
                  <option value="spending_desc">Total Belanja Tertinggi</option>
                  <option value="transactions_desc">Transaksi Terbanyak</option>
                  <option value="last_tx_desc">Transaksi Terbaru</option>
                  <option value="name_asc">Nama A - Z</option>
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
                      ? 'Tidak ada member yang cocok dengan filter'
                      : 'Belum ada member terdaftar'
                  }
                  description={
                    hasActiveFilters
                      ? 'Ubah kata kunci pencarian atau status member untuk menampilkan data lain.'
                      : 'Tambahkan member terlebih dahulu di modul Manajemen Member.'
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
                        <TableHead>Nama Member</TableHead>
                        <TableHead className="w-36">Nomor Telepon</TableHead>
                        <TableHead className="w-28 text-right">Transaksi</TableHead>
                        <TableHead className="w-36 text-right">Total Belanja</TableHead>
                        <TableHead className="w-36 text-right">Rata-rata</TableHead>
                        <TableHead className="w-40">Transaksi Terakhir</TableHead>
                        <TableHead className="w-24 text-right">Aksi</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pagedItems.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell>
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="truncate font-medium text-ink">{item.name}</span>
                              <Badge variant={item.status === 'aktif' ? 'success' : 'neutral'}>
                                {item.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                              </Badge>
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-xs text-ink-muted tabular-nums">
                            {item.phone}
                          </TableCell>
                          <TableCell className="text-right font-mono font-semibold text-ink tabular-nums">
                            {formatNumber(item.totalTransactions)}
                          </TableCell>
                          <TableCell className="text-right font-mono font-semibold text-accent tabular-nums">
                            {formatIdr(item.totalSpending)}
                          </TableCell>
                          <TableCell className="text-right font-mono text-ink tabular-nums">
                            {formatIdr(item.averageTransaction)}
                          </TableCell>
                          <TableCell className="font-mono text-xs text-ink-muted tabular-nums">
                            {item.lastTransactionAt
                              ? `${formatJakartaDateTime(item.lastTransactionAt)} WIB`
                              : 'Belum ada'}
                          </TableCell>
                          <TableCell className="text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setDetailMember(toMemberWithOrderCount(item))}
                              aria-label={`Lihat riwayat transaksi ${item.name}`}
                            >
                              <Eye className="size-4" aria-hidden="true" />
                              <span>Detail</span>
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile Cards (Zero Horizontal Overflow) */}
                <ul className="divide-y divide-border md:hidden">
                  {pagedItems.map((item) => (
                    <li key={item.id} className="space-y-2.5 px-4 py-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ink">{item.name}</p>
                          <p className="font-mono text-xs text-ink-muted tabular-nums">
                            {item.phone}
                          </p>
                        </div>
                        <Badge variant={item.status === 'aktif' ? 'success' : 'neutral'}>
                          {item.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-lg bg-canvas px-3 py-2 text-xs">
                        <div>
                          <p className="text-ink-muted">Transaksi</p>
                          <p className="font-mono font-semibold text-ink tabular-nums">
                            {formatNumber(item.totalTransactions)}x
                          </p>
                        </div>
                        <div>
                          <p className="text-ink-muted">Total Belanja</p>
                          <p className="font-mono font-semibold text-accent tabular-nums">
                            {formatIdr(item.totalSpending)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-ink-muted">Rata-rata</p>
                          <p className="font-mono font-semibold text-ink tabular-nums">
                            {formatIdr(item.averageTransaction)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono text-ink-muted tabular-nums">
                          Terakhir:{' '}
                          {item.lastTransactionAt
                            ? `${formatJakartaDateTime(item.lastTransactionAt)} WIB`
                            : 'Belum ada'}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setDetailMember(toMemberWithOrderCount(item))}
                        >
                          <Eye className="size-3.5" aria-hidden="true" />
                          <span>Detail</span>
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>

                <PaginationBar
                  page={currentPage}
                  pageSize={PAGE_SIZE}
                  totalCount={sortedItems.length}
                  onPageChange={setPage}
                  itemLabel="member"
                />
              </>
            )}
          </Card>
        </>
      ) : null}

      <MemberDetailDialog
        member={detailMember}
        onOpenChange={(open) => {
          if (!open) setDetailMember(null);
        }}
      />
    </div>
  );
}
