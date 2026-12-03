import { Link } from 'react-router-dom';
import { CheckCircle2, PackageX } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { formatIdr, formatNumber } from '@/lib/format';
import type { OutOfStockProduct } from '@/types/domain';

interface OutOfStockCardProps {
  outOfStockCount: number;
  products: OutOfStockProduct[];
}

export function OutOfStockCard({ outOfStockCount, products }: OutOfStockCardProps) {
  const remainingCount = Math.max(0, outOfStockCount - products.length);

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="flex-nowrap items-start">
        <div className="min-w-0 flex-1">
          <CardTitle>Stok Habis</CardTitle>
          <CardDescription>Produk dengan stok 0 yang perlu diisi ulang.</CardDescription>
        </div>
        <Badge variant={outOfStockCount > 0 ? 'danger' : 'success'} className="shrink-0">
          {outOfStockCount > 0 ? `${formatNumber(outOfStockCount)} Habis` : 'Aman'}
        </Badge>
      </CardHeader>

      <CardContent className="flex-1">
        {products.length === 0 ? (
          <div className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-lg border border-success-border/70 bg-success-soft/45 px-4 py-6 text-center">
            <CheckCircle2 className="size-6 text-success" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-ink">Tidak ada produk stok habis</p>
            <p className="mt-1 text-xs text-ink-muted">
              Seluruh produk terdaftar memiliki stok tersedia untuk dijual di kasir.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {products.map((product) => (
              <li key={product.id} className="flex items-center justify-between gap-3 py-3 first:pt-1">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink" title={product.name}>
                    {product.name}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {product.categoryName} ·{' '}
                    <span className="font-mono tabular-nums">{formatIdr(product.price)}</span>
                  </p>
                </div>
                <Badge variant="danger" className="shrink-0">
                  <PackageX className="size-3" aria-hidden="true" />
                  <span>0 unit</span>
                </Badge>
              </li>
            ))}
          </ul>
        )}

        {remainingCount > 0 && (
          <p className="mt-3 text-xs text-ink-muted">
            dan {formatNumber(remainingCount)} produk lainnya dengan stok habis.
          </p>
        )}
      </CardContent>

      <CardFooter>
        <Button asChild variant="outline" size="sm" className="w-full">
          <Link to="/products">Kelola Produk</Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
