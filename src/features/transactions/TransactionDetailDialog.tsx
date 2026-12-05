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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatIdr, formatJakartaDateTime, formatNumber } from '@/lib/format';
import type { TransactionRecord } from '@/services/transactionService';

interface TransactionDetailDialogProps {
  transaction: TransactionRecord | null;
  onOpenChange: (open: boolean) => void;
  onReprint: (transaction: TransactionRecord) => void;
}

export function TransactionDetailDialog({
  transaction,
  onOpenChange,
  onReprint,
}: TransactionDetailDialogProps) {
  return (
    <Dialog open={Boolean(transaction)} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        {transaction && (
          <>
            <DialogHeader>
              <DialogTitle className="font-mono">{transaction.invoiceNumber}</DialogTitle>
              <DialogDescription>
                Catatan transaksi permanen menggunakan snapshot harga dan nama produk saat
                pembayaran diproses.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <dl className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-canvas p-4 text-xs sm:grid-cols-3">
                <div>
                  <dt className="text-ink-muted">Waktu Transaksi (WIB)</dt>
                  <dd className="mt-1 font-mono font-semibold text-ink tabular-nums">
                    {formatJakartaDateTime(transaction.createdAt)} WIB
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Kasir</dt>
                  <dd className="mt-1 font-semibold text-ink">{transaction.cashierName}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Pelanggan</dt>
                  <dd className="mt-1 font-semibold text-ink">
                    {transaction.memberName ?? 'Pembeli umum'}
                  </dd>
                </div>
              </dl>

              <div className="overflow-hidden rounded-lg border border-border bg-surface">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Produk (Snapshot)</TableHead>
                      <TableHead className="w-20 text-right">Qty</TableHead>
                      <TableHead className="w-32 text-right">Harga Satuan</TableHead>
                      <TableHead className="w-32 text-right">Subtotal</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {transaction.items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="font-medium text-ink">{item.productName}</TableCell>
                        <TableCell className="text-right font-mono tabular-nums">
                          {formatNumber(item.quantity)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs text-ink-muted tabular-nums">
                          {formatIdr(item.price)}
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold text-ink tabular-nums">
                          {formatIdr(item.subtotal)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <dl className="rounded-lg border border-border bg-canvas p-4 space-y-1.5 text-sm tabular-nums">
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <dt>Total Unit Terjual</dt>
                  <dd className="font-mono font-medium text-ink">
                    {formatNumber(transaction.totalUnits)} unit
                  </dd>
                </div>
                <div className="flex items-center justify-between pt-1 text-base font-bold text-ink">
                  <dt>Total Belanja</dt>
                  <dd className="font-mono text-accent">{formatIdr(transaction.total)}</dd>
                </div>
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <dt>Uang Diterima</dt>
                  <dd className="font-mono text-ink">{formatIdr(transaction.paidAmount)}</dd>
                </div>
                <div className="flex items-center justify-between text-xs text-ink-muted">
                  <dt>Kembalian</dt>
                  <dd className="font-mono font-semibold text-ink">
                    {formatIdr(transaction.changeAmount)}
                  </dd>
                </div>
              </dl>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Tutup
              </Button>
              <Button
                onClick={() => {
                  onOpenChange(false);
                  onReprint(transaction);
                }}
              >
                <Printer className="size-4" aria-hidden="true" />
                <span>Cetak Ulang Struk</span>
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
