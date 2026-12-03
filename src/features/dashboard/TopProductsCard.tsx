import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { formatNumber } from '@/lib/format';
import type { TopProductStat } from '@/types/domain';

interface TopProductsCardProps {
  products: TopProductStat[];
}

export function TopProductsCard({ products }: TopProductsCardProps) {
  const maxQty = Math.max(1, ...products.map((item) => item.totalQuantity));

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="items-center">
        <div className="min-w-0">
          <CardTitle>Produk Terlaris</CardTitle>
          <CardDescription>Peringkat 5 produk berdasarkan total unit terjual.</CardDescription>
        </div>
      </CardHeader>

      <CardContent className="flex-1">
        {products.length === 0 ? (
          <div className="flex min-h-[180px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface-subtle/40 px-4 py-6 text-center">
            <p className="text-sm font-medium text-ink">Belum ada data penjualan produk</p>
            <p className="mt-1 text-xs text-ink-muted">
              Peringkat akan muncul otomatis setelah transaksi tercatat.
            </p>
          </div>
        ) : (
          <ol className="flex flex-col gap-3.5">
            {products.map((product, index) => {
              const barPercent = Math.max(6, Math.round((product.totalQuantity / maxQty) * 100));
              return (
                <li key={product.productId} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <span className="w-5 shrink-0 font-mono text-xs font-semibold text-ink-muted tabular-nums">
                        {index + 1}.
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink" title={product.productName}>
                          {product.productName}
                        </p>
                        <p className="text-xs text-ink-muted">{product.categoryName}</p>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-semibold text-ink tabular-nums">
                      {formatNumber(product.totalQuantity)} unit
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`Penjualan ${product.productName}: ${product.totalQuantity} unit`}
                    aria-valuenow={barPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle"
                  >
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${barPercent}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </CardContent>

      <CardFooter>
        <Button asChild variant="outline" size="sm" className="w-full">
          <Link to="/reports/products">Lihat Laporan Produk</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
