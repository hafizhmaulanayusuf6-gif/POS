import { Boxes, ImageOff, Pencil } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatIdr, formatJakartaDateTime, formatNumber } from '@/lib/format';
import type { ProductWithCategory } from '@/services/productService';

interface ProductDetailDialogProps {
  product: ProductWithCategory | null;
  onOpenChange: (open: boolean) => void;
  onEdit: (product: ProductWithCategory) => void;
  onAdjustStock: (product: ProductWithCategory) => void;
}

export function ProductDetailDialog({
  product,
  onOpenChange,
  onEdit,
  onAdjustStock,
}: ProductDetailDialogProps) {
  return (
    <Dialog open={Boolean(product)} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        {product && (
          <>
            <DialogHeader>
              <DialogTitle>{product.name}</DialogTitle>
              <DialogDescription>Detail informasi katalog dan ketersediaan stok.</DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <div className="overflow-hidden rounded-lg border border-border bg-canvas">
                {product.imageUrl ? (
                  <img
                    src={product.imageUrl}
                    alt={product.name}
                    className="h-52 w-full object-contain bg-surface"
                  />
                ) : (
                  <div className="flex h-40 flex-col items-center justify-center gap-2 text-ink-muted">
                    <ImageOff className="size-7" aria-hidden="true" />
                    <span className="text-xs">Belum ada gambar produk</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-border bg-canvas p-3">
                  <p className="text-xs text-ink-muted">Harga Jual</p>
                  <p className="mt-1 font-mono text-base font-semibold text-ink tabular-nums">
                    {formatIdr(product.price)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-canvas p-3">
                  <p className="text-xs text-ink-muted">Stok Saat Ini</p>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="font-mono text-base font-semibold text-ink tabular-nums">
                      {formatNumber(product.stock)} unit
                    </span>
                    <Badge variant={product.stock > 0 ? 'success' : 'danger'}>
                      {product.stock > 0 ? 'Tersedia' : 'Habis'}
                    </Badge>
                  </div>
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex items-center justify-between gap-3 border-b border-border pb-2">
                  <span className="text-ink-muted">Kategori</span>
                  <Badge variant="accent">{product.categoryName}</Badge>
                </div>
                <div className="flex items-center justify-between gap-3 border-b border-border pb-2">
                  <span className="text-ink-muted">Dibuat (WIB)</span>
                  <span className="font-mono text-xs text-ink tabular-nums">
                    {formatJakartaDateTime(product.created_at)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 border-b border-border pb-2">
                  <span className="text-ink-muted">Diperbarui (WIB)</span>
                  <span className="font-mono text-xs text-ink tabular-nums">
                    {formatJakartaDateTime(product.updated_at)}
                  </span>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold tracking-[0.02em] text-ink-muted uppercase">
                  Deskripsi
                </p>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-ink">
                  {product.description.trim() || 'Tidak ada deskripsi produk.'}
                </p>
              </div>
            </div>

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  onOpenChange(false);
                  onAdjustStock(product);
                }}
              >
                <Boxes className="size-4" aria-hidden="true" />
                <span>Sesuaikan Stok</span>
              </Button>
              <Button
                onClick={() => {
                  onOpenChange(false);
                  onEdit(product);
                }}
              >
                <Pencil className="size-4" aria-hidden="true" />
                <span>Edit Produk</span>
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
