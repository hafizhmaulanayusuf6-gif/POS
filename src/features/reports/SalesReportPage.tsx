import * as React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CalendarDays, Package, ReceiptText } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { StateCard } from '@/components/shared/StateCard';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ReportExportActions } from '@/features/reports/ReportExportActions';
import { useSalesReportQuery } from '@/features/reports/useReports';
import { buildSalesCsvFilename, buildSalesReportCsv, exportToCsv } from '@/lib/csvExport';
import {
  buildSalesExcelFilename,
  buildSalesReportWorkbookBuffer,
  downloadXlsxBuffer,
} from '@/lib/excelExport';
import { copyReportToClipboard, formatSalesReportForWhatsapp } from '@/lib/whatsappReport';
import {
  getJakartaDateKey,
  resolveJakartaPeriod,
  type ReportPeriodPreset,
} from '@/lib/dateRange';
import { formatCompactIdr, formatIdr, formatNumber } from '@/lib/format';
import type { DailyReportPoint } from '@/services/reportService';
import { useUiStore } from '@/stores/uiStore';

const PRESET_OPTIONS: Array<{ value: ReportPeriodPreset; label: string }> = [
  { value: 'today', label: 'Hari ini' },
  { value: 'last7days', label: '7 hari terakhir' },
  { value: 'thisMonth', label: 'Bulan ini' },
  { value: 'custom', label: 'Rentang kustom' },
];

export function SalesReportPage() {
  const addToast = useUiStore((state) => state.addToast);
  const todayWib = React.useMemo(() => getJakartaDateKey(new Date()), []);

  const [preset, setPreset] = React.useState<ReportPeriodPreset>('last7days');
  const [customStart, setCustomStart] = React.useState(todayWib);
  const [customEnd, setCustomEnd] = React.useState(todayWib);
  const [chartMetric, setChartMetric] = React.useState<'revenue' | 'transactions'>('revenue');
  const [isExportingExcel, setIsExportingExcel] = React.useState(false);
  const [isCopyingWhatsapp, setIsCopyingWhatsapp] = React.useState(false);
  const [copiedRecently, setCopiedRecently] = React.useState(false);
  const copyTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const activeRange = React.useMemo(
    () =>
      resolveJakartaPeriod(
        preset,
        preset === 'custom' ? { startDate: customStart, endDate: customEnd } : undefined,
      ),
    [preset, customStart, customEnd],
  );

  const reportQuery = useSalesReportQuery(activeRange);
  const report = reportQuery.data;

  function getFilterSummaryText(): string {
    const presetLabel =
      PRESET_OPTIONS.find((opt) => opt.value === preset)?.label ?? 'Periode terpilih';
    return `Preset: ${presetLabel}`;
  }

  function handleExportCsv() {
    if (!report || report.transactions.length === 0) return;
    const csv = buildSalesReportCsv(report.transactions);
    const filename = buildSalesCsvFilename(todayWib);
    exportToCsv(csv, filename);
    const countLabel = formatNumber(report.transactions.length);
    addToast({
      title: 'Laporan CSV diunduh',
      description:
        report.transactions.length >= 100
          ? `Seluruh ${countLabel} transaksi hasil filter disertakan ke ${filename}.`
          : `${countLabel} transaksi diekspor ke ${filename}.`,
      variant: 'success',
    });
  }

  async function handleExportExcel() {
    if (!report || report.transactions.length === 0 || isExportingExcel) return;
    setIsExportingExcel(true);
    try {
      const filename = buildSalesExcelFilename(report.range.startDate, report.range.endDate);
      const buffer = await buildSalesReportWorkbookBuffer(report, {
        filterSummary: getFilterSummaryText(),
      });
      downloadXlsxBuffer(buffer, filename);
      const countLabel = formatNumber(report.transactions.length);
      addToast({
        title: 'Laporan Excel diunduh',
        description:
          report.transactions.length >= 100
            ? `Seluruh ${countLabel} transaksi hasil filter disertakan ke ${filename}.`
            : `${countLabel} transaksi diekspor ke ${filename}.`,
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
      setIsExportingExcel(false);
    }
  }

  async function handleCopyWhatsapp() {
    if (!report || report.transactions.length === 0 || isCopyingWhatsapp) return;
    setIsCopyingWhatsapp(true);
    try {
      const text = formatSalesReportForWhatsapp(report, {
        filterSummary: getFilterSummaryText(),
      });
      const result = await copyReportToClipboard(text);
      if (result.ok) {
        setCopiedRecently(true);
        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => setCopiedRecently(false), 2000);
        addToast({
          title: 'Laporan berhasil disalin. Silakan paste ke WhatsApp.',
          description:
            report.transactions.length >= 100
              ? `Ringkasan dari seluruh ${formatNumber(report.transactions.length)} transaksi hasil filter disertakan.`
              : `Ringkasan ${formatNumber(report.transactions.length)} transaksi siap ditempel.`,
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
        title="Laporan Penjualan"
        description="Analisis omzet, jumlah transaksi, tren harian, dan produk terlaris berdasarkan snapshot transaksi aktual."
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
            disabled={reportQuery.isLoading || !report || report.transactions.length === 0}
            isExportingExcel={isExportingExcel}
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
            aria-label="Pilih periode laporan"
            className="flex flex-wrap items-center gap-1.5"
          >
            {PRESET_OPTIONS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setPreset(item.value)}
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
                <label htmlFor="report-start-date" className="w-14 shrink-0 text-xs font-medium text-ink-muted sm:w-auto">
                  Dari
                </label>
                <Input
                  id="report-start-date"
                  type="date"
                  value={customStart}
                  max={customEnd}
                  onChange={(event) => setCustomStart(event.target.value)}
                  className="min-w-0 flex-1 sm:w-40 sm:flex-none sm:min-h-[38px] text-xs sm:text-sm"
                />
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="report-end-date" className="w-14 shrink-0 text-xs font-medium text-ink-muted sm:w-auto">
                  Sampai
                </label>
                <Input
                  id="report-end-date"
                  type="date"
                  value={customEnd}
                  min={customStart}
                  onChange={(event) => setCustomEnd(event.target.value)}
                  className="min-w-0 flex-1 sm:w-40 sm:flex-none sm:min-h-[38px] text-xs sm:text-sm"
                />
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Main Report Content */}
      {reportQuery.isLoading ? (
        <div className="space-y-4" role="status" aria-label="Memuat laporan penjualan">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <Skeleton className="h-40 w-full rounded-xl lg:col-span-7" />
            <Skeleton className="h-40 w-full rounded-xl lg:col-span-5" />
          </div>
          <Skeleton className="h-80 w-full rounded-xl" />
          <Skeleton className="h-60 w-full rounded-xl" />
        </div>
      ) : reportQuery.isError ? (
        <StateCard
          variant="error"
          title="Laporan penjualan gagal dimuat"
          description={
            reportQuery.error instanceof Error
              ? reportQuery.error.message
              : 'Terjadi kendala saat mengambil data laporan dari Supabase.'
          }
          actionLabel="Coba Lagi"
          onAction={() => void reportQuery.refetch()}
        />
      ) : report ? (
        <>
          {/* Summary Strip (Asymmetric 7/5 layout matching ZieMarket focal hierarchy) */}
          <section aria-label="Ringkasan penjualan periode terpilih" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-7 flex flex-col justify-between p-5 sm:p-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold tracking-[0.02em] text-ink-muted uppercase">
                    Total Omzet Periode
                  </p>
                  <Badge variant="accent">Snapshot Aktual</Badge>
                </div>
                <p className="mt-2 font-mono text-[clamp(1.75rem,3vw,2.25rem)] font-bold tracking-[-0.02em] text-ink tabular-nums leading-none">
                  {formatIdr(report.totalRevenue)}
                </p>
                <p className="mt-2 text-xs text-ink-muted">
                  Dihitung dari total belanja seluruh transaksi berhasil pada periode WIB terpilih.
                </p>
              </div>

              <div className="mt-5 border-t border-border pt-4">
                <p className="text-xs font-medium text-ink-muted">Rata-rata Nilai Transaksi</p>
                <p className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                  {formatIdr(report.averageTransactionValue)}
                </p>
              </div>
            </Card>

            <Card className="lg:col-span-5 grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-1 lg:divide-x-0 lg:divide-y">
              <div className="flex items-center justify-between gap-3 px-5 py-5">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                    <ReceiptText className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-muted">Jumlah Transaksi</p>
                    <p className="text-xs text-ink-muted">Order berhasil tercatat</p>
                  </div>
                </div>
                <p className="font-mono text-2xl font-bold text-ink tabular-nums">
                  {formatNumber(report.totalTransactions)}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 px-5 py-5">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-ink">
                    <Package className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-muted">Total Item Terjual</p>
                    <p className="text-xs text-ink-muted">Akumulasi kuantitas snapshot</p>
                  </div>
                </div>
                <p className="font-mono text-2xl font-bold text-ink tabular-nums">
                  {formatNumber(report.totalItemsSold)}
                </p>
              </div>
            </Card>
          </section>

          {/* Daily Sales & Transaction Trend Chart */}
          <Card>
            <CardHeader className="items-center">
              <div className="min-w-0">
                <CardTitle>
                  {chartMetric === 'revenue'
                    ? 'Tren Omzet Harian (WIB)'
                    : 'Jumlah Transaksi per Hari (WIB)'}
                </CardTitle>
                <CardDescription>
                  Ringkasan harian pada periode {report.range.startDate} sampai{' '}
                  {report.range.endDate}.
                </CardDescription>
              </div>

              <div
                role="group"
                aria-label="Pilih metrik grafik laporan"
                className="inline-flex rounded-lg border border-border bg-canvas p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setChartMetric('revenue')}
                  aria-pressed={chartMetric === 'revenue'}
                  className={`min-h-[36px] rounded-md px-3 text-xs font-medium transition-colors ${
                    chartMetric === 'revenue'
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Omzet (Rp)
                </button>
                <button
                  type="button"
                  onClick={() => setChartMetric('transactions')}
                  aria-pressed={chartMetric === 'transactions'}
                  className={`min-h-[36px] rounded-md px-3 text-xs font-medium transition-colors ${
                    chartMetric === 'transactions'
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Transaksi
                </button>
              </div>
            </CardHeader>

            <CardContent>
              {report.totalTransactions === 0 ? (
                <div className="flex h-[240px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface-subtle/40 px-4 text-center">
                  <p className="text-sm font-medium text-ink">
                    Belum ada transaksi pada periode ini
                  </p>
                  <p className="mt-1 text-xs text-ink-muted">
                    Pilih rentang tanggal lain atau selesaikan transaksi baru di halaman Kasir / POS.
                  </p>
                </div>
              ) : (
                <div className="h-[260px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    {chartMetric === 'revenue' ? (
                      <BarChart
                        data={report.dailySeries}
                        margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                        barCategoryGap="24%"
                      >
                        <CartesianGrid vertical={false} stroke="#E2DFD7" strokeDasharray="3 4" />
                        <XAxis
                          dataKey="shortDate"
                          axisLine={{ stroke: '#E2DFD7' }}
                          tickLine={false}
                          tick={{ fill: '#555C57', fontSize: 11 }}
                        />
                        <YAxis
                          width={60}
                          axisLine={false}
                          tickLine={false}
                          tickFormatter={(val: number) => formatCompactIdr(val)}
                          tick={{ fill: '#555C57', fontSize: 11 }}
                        />
                        <Tooltip
                          cursor={{ fill: '#F1EFEA' }}
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const pt = payload[0].payload as DailyReportPoint;
                            return (
                              <div className="rounded-lg border border-border bg-surface px-3 py-2 shadow-md">
                                <p className="text-xs font-medium text-ink-muted">
                                  {pt.dayLabel}, {pt.fullDate}
                                </p>
                                <p className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
                                  {formatIdr(pt.total)}
                                </p>
                                <p className="font-mono text-[11px] text-ink-muted tabular-nums">
                                  {formatNumber(pt.transactionCount)} transaksi
                                </p>
                              </div>
                            );
                          }}
                        />
                        <Bar
                          dataKey="total"
                          name="Omzet harian"
                          fill="#16654B"
                          radius={[6, 6, 0, 0]}
                          maxBarSize={42}
                          isAnimationActive={false}
                        />
                      </BarChart>
                    ) : (
                      <LineChart
                        data={report.dailySeries}
                        margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                      >
                        <CartesianGrid vertical={false} stroke="#E2DFD7" strokeDasharray="3 4" />
                        <XAxis
                          dataKey="shortDate"
                          axisLine={{ stroke: '#E2DFD7' }}
                          tickLine={false}
                          tick={{ fill: '#555C57', fontSize: 11 }}
                        />
                        <YAxis
                          width={40}
                          allowDecimals={false}
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: '#555C57', fontSize: 11 }}
                        />
                        <Tooltip
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const pt = payload[0].payload as DailyReportPoint;
                            return (
                              <div className="rounded-lg border border-border bg-surface px-3 py-2 shadow-md">
                                <p className="text-xs font-medium text-ink-muted">
                                  {pt.dayLabel}, {pt.fullDate}
                                </p>
                                <p className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
                                  {formatNumber(pt.transactionCount)} transaksi
                                </p>
                                <p className="font-mono text-[11px] text-ink-muted tabular-nums">
                                  Omzet {formatIdr(pt.total)}
                                </p>
                              </div>
                            );
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey="transactionCount"
                          name="Jumlah transaksi"
                          stroke="#16654B"
                          strokeWidth={2.25}
                          dot={{ r: 3.5, fill: '#16654B' }}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    )}
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Top Selling Products (Snapshot Revenue) */}
          <Card className="overflow-hidden">
            <CardHeader>
              <div>
                <CardTitle>Produk Terlaris</CardTitle>
                <CardDescription>
                  Diurutkan berdasarkan total unit terjual dengan nilai penjualan dari snapshot
                  transaksi.
                </CardDescription>
              </div>
            </CardHeader>

            {report.topProducts.length === 0 ? (
              <CardContent>
                <StateCard
                  variant="empty"
                  title="Belum ada produk terjual pada periode ini"
                  description="Daftar produk terlaris akan tampil setelah ada transaksi selesai."
                />
              </CardContent>
            ) : (
              <>
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="w-16">No</TableHead>
                        <TableHead>Nama Produk (Snapshot)</TableHead>
                        <TableHead className="w-36 text-right">Unit Terjual</TableHead>
                        <TableHead className="w-44 text-right">Nilai Penjualan</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {report.topProducts.slice(0, 15).map((item, idx) => (
                        <TableRow key={item.productId}>
                          <TableCell className="font-mono text-xs text-ink-muted tabular-nums">
                            {idx + 1}
                          </TableCell>
                          <TableCell className="font-medium text-ink">{item.productName}</TableCell>
                          <TableCell className="text-right font-mono font-semibold text-ink tabular-nums">
                            {formatNumber(item.totalQuantity)} unit
                          </TableCell>
                          <TableCell className="text-right font-mono font-semibold text-accent tabular-nums">
                            {formatIdr(item.totalRevenue)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <ul className="divide-y divide-border md:hidden">
                  {report.topProducts.slice(0, 15).map((item, idx) => (
                    <li key={item.productId} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">
                          <span className="mr-1.5 font-mono text-xs text-ink-muted">
                            {idx + 1}.
                          </span>
                          {item.productName}
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-ink-muted tabular-nums">
                          {formatNumber(item.totalQuantity)} unit terjual
                        </p>
                      </div>
                      <span className="shrink-0 font-mono text-sm font-semibold text-accent tabular-nums">
                        {formatIdr(item.totalRevenue)}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
