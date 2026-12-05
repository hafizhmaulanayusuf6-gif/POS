import { CheckCircle2, Printer, RotateCcw } from 'lucide-react';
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
import { usePreferencesStore } from '@/stores/preferencesStore';
import type { CreateSaleResult } from '@/types/database.types';

interface SaleReceiptDialogProps {
  receipt: CreateSaleResult | null;
  onNewTransaction: () => void;
  mode?: 'checkout' | 'reprint';
}

export function SaleReceiptDialog({
  receipt,
  onNewTransaction,
  mode = 'checkout',
}: SaleReceiptDialogProps) {
  const showCashierName = usePreferencesStore((state) => state.receiptShowCashierName);
  const showFooterNote = usePreferencesStore((state) => state.receiptShowFooterNote);

  if (!receipt) return null;

  const isReprint = mode === 'reprint';
  const totalUnits = receipt.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <Dialog
      open={Boolean(receipt)}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onNewTransaction();
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            {!isReprint && (
              <CheckCircle2 className="size-5 text-success shrink-0" aria-hidden="true" />
            )}
            <DialogTitle>{isReprint ? 'Struk Pembayaran' : 'Transaksi Berhasil'}</DialogTitle>
          </div>
          <DialogDescription>
            {isReprint
              ? 'Cetak ulang struk berdasarkan snapshot transaksi resmi dari database.'
              : 'Struk resmi dibuat dari catatan transaksi database ZieMarket.'}
          </DialogDescription>
        </DialogHeader>

        {receipt.idempotent_replay && (
          <div className="flex justify-center">
            <Badge variant="accent">Dipulihkan aman tanpa transaksi ganda</Badge>
          </div>
        )}

        <div
          id="ziemarket-printable-receipt"
          className="mx-auto w-full max-w-[320px] rounded-lg border border-border bg-canvas p-4 font-mono text-xs text-ink"
        >
          <div className="text-center">
            <p className="text-sm font-bold tracking-wide">ZieMarket</p>
            <p className="text-[11px] text-ink-muted">Struk Pembayaran</p>
          </div>

          <hr className="my-3 border-t border-dashed border-border-strong/70" />

          <dl className="space-y-1">
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">No. Invoice</dt>
              <dd className="text-right font-semibold">{receipt.invoice_number}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Tanggal</dt>
              <dd className="text-right tabular-nums">
                {formatJakartaDateTime(receipt.created_at)} WIB
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Pelanggan</dt>
              <dd className="text-right">{receipt.member?.name ?? 'Pembeli umum'}</dd>
            </div>
            {showCashierName && (
              <div className="flex justify-between gap-2">
                <dt className="text-ink-muted">Kasir</dt>
                <dd className="text-right">{receipt.cashier_name}</dd>
              </div>
            )}
          </dl>

          <hr className="my-3 border-t border-dashed border-border-strong/70" />

          <ul className="space-y-2">
            {receipt.items.map((item) => (
              <li key={item.id}>
                <p className="font-sans text-xs font-semibold text-ink">{item.product_name}</p>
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
              <dd>{formatIdr(receipt.total)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Uang Diterima</dt>
              <dd>{formatIdr(receipt.paid_amount)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-muted">Kembalian</dt>
              <dd className="font-semibold text-accent">{formatIdr(receipt.change_amount)}</dd>
            </div>
          </dl>

          {showFooterNote && (
            <>
              <hr className="my-3 border-t border-dashed border-border-strong/70" />
              <p className="text-center text-[11px] text-ink-muted">
                Terima kasih telah berbelanja.
              </p>
            </>
          )}
        </div>

        <DialogFooter>
          <Button variant={isReprint ? 'primary' : 'outline'} onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden="true" />
            <span>{isReprint ? 'Cetak Ulang Struk' : 'Cetak Struk'}</span>
          </Button>
          <Button variant={isReprint ? 'outline' : 'primary'} onClick={onNewTransaction}>
            {!isReprint && <RotateCcw className="size-4" aria-hidden="true" />}
            <span>{isReprint ? 'Tutup' : 'Transaksi Baru'}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
