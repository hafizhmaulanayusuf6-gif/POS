import { Link } from 'react-router-dom';
import {
  CalendarDays,
  FileBarChart2,
  Package,
  Plus,
  ShoppingBag,
  Users,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { StateCard } from '@/components/shared/StateCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DashboardSkeleton } from '@/features/dashboard/DashboardSkeleton';
import { OutOfStockCard } from '@/features/dashboard/OutOfStockCard';
import { RecentOrdersCard } from '@/features/dashboard/RecentOrdersCard';
import { SalesChartCard } from '@/features/dashboard/SalesChartCard';
import { TopProductsCard } from '@/features/dashboard/TopProductsCard';
import { useDashboardSummaryQuery } from '@/features/reports/useReports';
import { formatIdr, formatJakartaFullDate, formatNumber } from '@/lib/format';

export function DashboardPage() {
  const dashboardQuery = useDashboardSummaryQuery();
  const todayLabel = formatJakartaFullDate(new Date());

  const data = dashboardQuery.data;
  const averageOrder =
    data && data.todayTransactions > 0 ? Math.round(data.todaySales / data.todayTransactions) : 0;

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Dashboard"
        description="Pantau omzet harian, transaksi kasir, dan ketersediaan stok toko dalam satu layar."
        meta={
          <span className="inline-flex items-center gap-1.5 font-medium text-ink-muted">
            <CalendarDays className="size-3.5 text-accent" aria-hidden="true" />
            <span>{todayLabel} (WIB)</span>
          </span>
        }
        actions={
          <>
            <Button asChild variant="outline" size="md">
              <Link to="/reports">
                <FileBarChart2 className="size-4" aria-hidden="true" />
                <span>Laporan Penjualan</span>
              </Link>
            </Button>
            <Button asChild variant="primary" size="md">
              <Link to="/cashier">
                <Plus className="size-4" aria-hidden="true" />
                <span>Transaksi Baru</span>
              </Link>
            </Button>
          </>
        }
      />

      {dashboardQuery.isLoading ? (
        <DashboardSkeleton />
      ) : dashboardQuery.isError || !data ? (
        <StateCard
          variant="error"
          title="Ringkasan toko gagal dimuat"
          description={
            dashboardQuery.error instanceof Error
              ? dashboardQuery.error.message
              : 'Koneksi ke layanan data tidak merespons. Periksa koneksi jaringan atau coba muat ulang ringkasan dashboard.'
          }
          actionLabel="Coba Lagi"
          onAction={() => void dashboardQuery.refetch()}
        />
      ) : (
        <>
          {/* Focal Operational Pulse (Asymmetric 7/5 layout) */}
          <section
            aria-label="Ringkasan operasional hari ini"
            className="grid grid-cols-1 gap-4 lg:grid-cols-12"
          >
            <Card className="lg:col-span-7 flex flex-col justify-between p-5 sm:p-6">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold tracking-[0.02em] text-ink-muted uppercase">
                    Omzet Hari Ini
                  </p>
                  <Badge variant="accent">Hari Ini (WIB)</Badge>
                </div>
                <p className="mt-2 font-mono text-[clamp(1.75rem,3vw,2.25rem)] font-bold tracking-[-0.02em] text-ink tabular-nums leading-none">
                  {formatIdr(data.todaySales)}
                </p>
                <p className="mt-2 text-xs text-ink-muted">
                  Total nilai penjualan dari seluruh transaksi hari ini (bukan total uang tunai
                  diterima).
                </p>
              </div>

              <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-border pt-4">
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Transaksi Hari Ini</dt>
                  <dd className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                    {formatNumber(data.todayTransactions)}{' '}
                    <span className="font-sans text-xs font-normal text-ink-muted">transaksi</span>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-ink-muted">Rata-rata Belanja</dt>
                  <dd className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                    {formatIdr(averageOrder)}
                  </dd>
                </div>
              </dl>
            </Card>

            {/* Master Data & Inventory Status Rail */}
            <Card className="lg:col-span-5 grid grid-cols-1 divide-y divide-border md:grid-cols-3 md:divide-x md:divide-y-0 lg:grid-cols-1 lg:divide-x-0 lg:divide-y">
              <div className="flex items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-ink">
                    <Package className="size-5" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-muted">Total Produk</p>
                    <p className="text-xs text-ink-muted">Katalog terdaftar di toko</p>
                  </div>
                </div>
                <p className="font-mono text-xl font-semibold text-ink tabular-nums">
                  {formatNumber(data.totalProducts)}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-ink">
                    <Users className="size-5" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-muted">Total Member</p>
                    <p className="text-xs text-ink-muted">Pelanggan terdaftar</p>
                  </div>
                </div>
                <p className="font-mono text-xl font-semibold text-ink tabular-nums">
                  {formatNumber(data.totalMembers)}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 px-5 py-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${
                      data.outOfStockCount > 0
                        ? 'bg-danger-soft text-danger'
                        : 'bg-success-soft text-success'
                    }`}
                  >
                    <ShoppingBag className="size-5" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-muted">Produk Stok Habis</p>
                    <p className="text-xs text-ink-muted">
                      {data.outOfStockCount > 0 ? 'Perlu segera restok' : 'Semua produk tersedia'}
                    </p>
                  </div>
                </div>
                <Badge
                  variant={data.outOfStockCount > 0 ? 'danger' : 'success'}
                  className="font-mono text-sm px-2.5 py-1"
                >
                  {formatNumber(data.outOfStockCount)}
                </Badge>
              </div>
            </Card>
          </section>

          {/* Analytical & Urgent Alert Row */}
          <section
            aria-label="Grafik penjualan dan peringatan stok"
            className="grid grid-cols-1 gap-4 lg:grid-cols-12"
          >
            <div className="lg:col-span-8 min-w-0">
              <SalesChartCard dailySales={data.dailySales} />
            </div>
            <div className="lg:col-span-4 min-w-0">
              <OutOfStockCard
                outOfStockCount={data.outOfStockCount}
                products={data.outOfStockProducts}
              />
            </div>
          </section>

          {/* Recent Transactions & Top Products Row */}
          <section
            aria-label="Transaksi terbaru dan produk terlaris"
            className="grid grid-cols-1 gap-4 lg:grid-cols-12"
          >
            <div className="lg:col-span-8 min-w-0">
              <RecentOrdersCard orders={data.recentOrders} />
            </div>
            <div className="lg:col-span-4 min-w-0">
              <TopProductsCard products={data.topProducts} />
            </div>
          </section>
        </>
      )}
    </div>
  );
}
