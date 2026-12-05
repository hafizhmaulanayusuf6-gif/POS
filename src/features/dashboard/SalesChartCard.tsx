import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3, Table2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCompactIdr, formatIdr, formatNumber } from '@/lib/format';
import type { DailySalesPoint } from '@/types/domain';

interface SalesChartCardProps {
  dailySales: DailySalesPoint[];
}

export function SalesChartCard({ dailySales }: SalesChartCardProps) {
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart');
  const [metric, setMetric] = useState<'total' | 'transactionCount'>('total');

  const sevenDayTotal = dailySales.reduce((acc, day) => acc + day.total, 0);
  const sevenDayTransactions = dailySales.reduce(
    (acc, day) => acc + (day.transactionCount ?? 0),
    0,
  );
  const hasAnySales = sevenDayTotal > 0 || sevenDayTransactions > 0;

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="items-center gap-3">
        <div className="min-w-0">
          <CardTitle>Pergerakan Omzet 7 Hari Terakhir</CardTitle>
          <CardDescription>
            Perbandingan omzet dan jumlah transaksi harian (hari tanpa transaksi ditampilkan Rp0).
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="Pilih metrik grafik 7 hari"
            className="inline-flex rounded-lg border border-border bg-canvas p-0.5"
          >
            <button
              type="button"
              onClick={() => setMetric('total')}
              aria-pressed={metric === 'total'}
              className={`min-h-[34px] rounded-md px-2.5 text-xs font-medium transition-colors ${
                metric === 'total' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              Omzet
            </button>
            <button
              type="button"
              onClick={() => setMetric('transactionCount')}
              aria-pressed={metric === 'transactionCount'}
              className={`min-h-[34px] rounded-md px-2.5 text-xs font-medium transition-colors ${
                metric === 'transactionCount'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Transaksi
            </button>
          </div>

          <div
            role="group"
            aria-label="Mode tampilan grafik penjualan"
            className="inline-flex rounded-lg border border-border bg-canvas p-0.5"
          >
            <button
              type="button"
              onClick={() => setViewMode('chart')}
              aria-pressed={viewMode === 'chart'}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                viewMode === 'chart'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <BarChart3 className="size-3.5" aria-hidden="true" />
              <span>Grafik</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                viewMode === 'table'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Table2 className="size-3.5" aria-hidden="true" />
              <span>Tabel</span>
            </button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col justify-between gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border pb-3">
          <div>
            <p className="text-xs font-medium text-ink-muted">Total omzet 7 hari</p>
            <p className="mt-0.5 font-mono text-xl font-semibold tracking-tight text-ink tabular-nums">
              {formatIdr(sevenDayTotal)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-medium text-ink-muted">Total transaksi 7 hari</p>
            <p className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
              {formatNumber(sevenDayTransactions)} transaksi
            </p>
          </div>
        </div>

        {viewMode === 'chart' ? (
          <div className="w-full min-w-0">
            {!hasAnySales ? (
              <div className="flex h-[220px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface-subtle/40 px-4 text-center">
                <p className="text-sm font-medium text-ink">
                  Belum ada transaksi dalam 7 hari terakhir
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Grafik batang akan terisi otomatis setelah transaksi pertama tercatat di kasir.
                </p>
              </div>
            ) : (
              <div
                className="h-[235px] w-full min-w-0"
                role="img"
                aria-label={`Grafik penjualan 7 hari terakhir dengan total ${formatIdr(sevenDayTotal)}`}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={dailySales}
                    margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
                    barCategoryGap="24%"
                  >
                    <CartesianGrid vertical={false} stroke="#E2DFD7" strokeDasharray="3 4" />
                    <XAxis
                      dataKey="dayLabel"
                      axisLine={{ stroke: '#E2DFD7' }}
                      tickLine={false}
                      tick={{ fill: '#555C57', fontSize: 12, fontWeight: 500 }}
                    />
                    <YAxis
                      width={metric === 'total' ? 58 : 36}
                      allowDecimals={false}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(val: number) =>
                        metric === 'total' ? formatCompactIdr(val) : formatNumber(val)
                      }
                      tick={{ fill: '#555C57', fontSize: 11 }}
                    />
                    <Tooltip
                      cursor={{ fill: '#F1EFEA' }}
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const point = payload[0].payload as DailySalesPoint;
                        return (
                          <div className="rounded-lg border border-border bg-surface px-3 py-2 shadow-md">
                            <p className="text-xs font-medium text-ink-muted">
                              {point.dayLabel}, {point.fullDate}
                            </p>
                            <p className="mt-0.5 font-mono text-sm font-semibold text-ink tabular-nums">
                              {formatIdr(point.total)}
                            </p>
                            {typeof point.transactionCount === 'number' && (
                              <p className="font-mono text-[11px] text-ink-muted tabular-nums">
                                {formatNumber(point.transactionCount)} transaksi
                              </p>
                            )}
                          </div>
                        );
                      }}
                    />
                    <Bar
                      dataKey={metric}
                      name={metric === 'total' ? 'Omzet harian' : 'Transaksi harian'}
                      fill="#16654B"
                      radius={[6, 6, 0, 0]}
                      maxBarSize={44}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Hari</TableHead>
                <TableHead>Tanggal</TableHead>
                <TableHead className="text-right">Transaksi</TableHead>
                <TableHead className="text-right">Omzet</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {dailySales.map((day) => (
                <TableRow key={day.date}>
                  <TableCell className="font-medium">{day.dayLabel}</TableCell>
                  <TableCell className="font-mono text-xs text-ink-muted">{day.fullDate}</TableCell>
                  <TableCell className="text-right font-mono text-xs text-ink-muted tabular-nums">
                    {formatNumber(day.transactionCount ?? 0)}
                  </TableCell>
                  <TableCell className="text-right font-mono font-medium tabular-nums">
                    {formatIdr(day.total)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
