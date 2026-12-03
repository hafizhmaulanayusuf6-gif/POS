import { Printer } from 'lucide-react';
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
import { useUiStore } from '@/stores/uiStore';
import type { RecentOrder } from '@/types/domain';

interface ReceiptPreviewDialogProps {
  order: RecentOrder | null;
  onOpenChange: (open: boolean) => void;
}

export function ReceiptPreviewDialog({ order, onOpenChange }: ReceiptPreviewDialogProps) {
  const addToast = useUiStore((state) => state.addToast);

  if (!order) return null;

  const totalUnits = order.items.reduce((acc, item) => acc + item.quantity, 0);
  const changeAmount = Math.max(order.paidAmount - order.total, 0);

  return (
    <Dialog open={Boolean(order)} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Struk Pembayaran (Pratinjau)</DialogTitle>
          <DialogDescription>
            Snapshot item transaksi tersimpan persis seperti saat pembayaran diproses.
          </DialogDescription>
        </DialogHeader>

        <div className="mx-auto w-full max-w-[320px] rounded-lg border border-border bg-canvas p-4 font-mono text-xs text-ink">
          <div className="text-center">
            <p className="text-sm font-bold tracking-wide">ZieMarket</p>
            <p className="text-[11px] text-ink-muted">Struk Pembayaran</p>
          </div>

          <hr className="my-3 border-t border-dashed border-border-strong/70" />

          <dl className="space-y-1">
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">No. Invoice</dt>
              <dd className="text-right font-semibold">{order.invoiceNumber}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Tanggal</dt>
              <dd className="text-right tabular-nums">{formatJakartaDateTime(order.createdAt)} WIB</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Pelanggan</dt>
              <dd className="text-right">{order.customerName ?? 'Pembeli umum'}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Kasir</dt>
              <dd className="text-right">{order.cashierName}</dd>
            </div>
          </dl>

          <hr className="my-3 border-t border-dashed border-border-strong/70" />

          <ul className="space-y-2">
            {order.items.map((item) => (
              <li key={item.id}>
                <p className="font-sans text-xs font-semibold text-ink">{item.productName}</p>
                <div className="mt-0.5 flex justify-between gap-2 text-[11px] text-ink-muted tabular-nums">
                  <span>
                    {formatNumber(item.quantity)} x {formatIdr(item.price)}
                  </span>
                  <span className="font-medium text-ink">{formatIdr(item.subtotal)}</span>
                </div>
              </li>
            ))}
          </ul>

          <hr className="my-3 border-t border-dashed border-border-strong/70" />

          <dl className="space-y-1 tabular-nums">
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Total Item</dt>
              <dd>{formatNumber(totalUnits)}</dd>
            </div>
            <div className="flex justify-between gap-2 pt-1 text-sm font-bold text-ink">
              <dt>TOTAL</dt>
              <dd>{formatIdr(order.total)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Uang Diterima</dt>
              <dd>{formatIdr(order.paidAmount)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Kembalian</dt>
              <dd className="font-semibold text-accent">{formatIdr(changeAmount)}</dd>
            </div>
          </dl>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Tutup
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              addToast({
                title: 'Dialog cetak dibuka',
                description: `Menyiapkan struk ${order.invoiceNumber} untuk dicetak.`,
                variant: 'info',
              });
              window.print();
            }}
          >
            <Printer className="size-4" aria-hidden="true" />
            <span>Cetak Struk</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
