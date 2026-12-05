import * as React from 'react';
import { AlertCircle, AlertTriangle, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  calculateCartSummary,
  type PendingCheckoutAttempt,
  type PosCartItem,
} from '@/features/cashier/posStore';
import { formatIdr, formatNumber } from '@/lib/format';
import type { PosActiveMember } from '@/services/checkoutService';

interface CheckoutPaymentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: PosCartItem[];
  selectedMember: PosActiveMember | null;
  pendingAttempt: PendingCheckoutAttempt | null;
  errorMessage: string | null;
  onConfirmPayment: (paidAmount: number) => Promise<void>;
  onRetryAmbiguous: () => Promise<void>;
}

export function CheckoutPaymentDialog({
  open,
  onOpenChange,
  items,
  selectedMember,
  pendingAttempt,
  errorMessage,
  onConfirmPayment,
  onRetryAmbiguous,
}: CheckoutPaymentDialogProps) {
  const { totalUnits, subtotal } = calculateCartSummary(items);
  const [paidAmountInput, setPaidAmountInput] = React.useState<string>('');
  const [localError, setLocalError] = React.useState<string | null>(null);

  const isSubmitting = pendingAttempt?.status === 'submitting';
  const isAmbiguous = pendingAttempt?.status === 'ambiguous_network_error';

  React.useEffect(() => {
    if (!open) return;
    setLocalError(null);
    if (pendingAttempt?.status === 'ambiguous_network_error') {
      setPaidAmountInput(String(pendingAttempt.payload.paid_amount));
    } else {
      setPaidAmountInput(subtotal > 0 ? String(subtotal) : '0');
    }
  }, [open, subtotal, pendingAttempt]);

  const parsedPaidAmount =
    paidAmountInput.trim() === '' ? Number.NaN : Number(paidAmountInput.trim());
  const isValidPaidInteger =
    Number.isFinite(parsedPaidAmount) &&
    Number.isInteger(parsedPaidAmount) &&
    parsedPaidAmount >= 0 &&
    parsedPaidAmount <= 999_999_999_999;

  const changePreview = isValidPaidInteger ? parsedPaidAmount - subtotal : -1;
  const activeError = localError ?? errorMessage;

  const quickPresets = React.useMemo(() => {
    const candidates = [subtotal, 50_000, 100_000, 200_000];
    const unique: number[] = [];
    for (const amount of candidates) {
      if (amount >= subtotal && !unique.includes(amount)) {
        unique.push(amount);
      }
    }
    return unique.slice(0, 4);
  }, [subtotal]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;

    if (isAmbiguous) {
      await onRetryAmbiguous();
      return;
    }

    if (items.length === 0) {
      setLocalError('Keranjang masih kosong. Tambahkan produk terlebih dahulu.');
      return;
    }

    if (!isValidPaidInteger) {
      setLocalError('Masukkan nominal uang diterima dalam bilangan bulat Rupiah.');
      return;
    }

    if (parsedPaidAmount < subtotal) {
      setLocalError(
        `Uang diterima kurang ${formatIdr(subtotal - parsedPaidAmount)} dari total belanja.`,
      );
      return;
    }

    setLocalError(null);
    await onConfirmPayment(parsedPaidAmount);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isSubmitting) onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Konfirmasi Pembayaran</DialogTitle>
          <DialogDescription>
            Total akhir, harga, stok, dan nomor invoice diproses secara atomik oleh database.
          </DialogDescription>
        </DialogHeader>

        {/* Summary Card */}
        <div className="rounded-lg border border-border bg-canvas p-3.5 space-y-2 text-sm">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-ink-muted">Pelanggan</span>
            <span className="font-semibold text-ink">
              {selectedMember ? selectedMember.name : 'Pembeli umum'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-ink-muted">Jumlah Item</span>
            <span className="font-mono font-medium text-ink tabular-nums">
              {formatNumber(totalUnits)} unit ({formatNumber(items.length)} produk)
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 border-t border-border pt-2">
            <span className="font-semibold text-ink">Total Belanja</span>
            <span className="font-mono text-lg font-bold text-accent tabular-nums">
              {formatIdr(subtotal)}
            </span>
          </div>
        </div>

        {/* Ambiguous Network Alert */}
        {isAmbiguous && pendingAttempt ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-warning-border bg-warning-soft px-3.5 py-3 text-xs sm:text-sm text-warning"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Status transaksi belum terkonfirmasi</p>
              <p className="mt-0.5 leading-relaxed">
                {pendingAttempt.lastError ??
                  'Terjadi gangguan jaringan. Ulangi dengan kunci transaksi yang sama agar tidak terjadi transaksi ganda.'}
              </p>
              <p className="mt-1 font-mono text-[11px]">
                Kunci idempotensi: {pendingAttempt.idempotencyKey.slice(0, 8)}
              </p>
            </div>
          </div>
        ) : (
          activeError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-danger-border bg-danger-soft px-3.5 py-3 text-xs sm:text-sm text-danger"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{activeError}</span>
            </div>
          )
        )}

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
          <div>
            <label
              htmlFor="pos-paid-amount"
              className="mb-1.5 block text-sm font-medium text-ink"
            >
              Uang Diterima (Tunai Rp)
            </label>
            <Input
              id="pos-paid-amount"
              type="number"
              min={0}
              max={999999999999}
              step={1}
              value={paidAmountInput}
              onChange={(event) => {
                setLocalError(null);
                setPaidAmountInput(event.target.value);
              }}
              disabled={isSubmitting || isAmbiguous}
              aria-invalid={Boolean(localError)}
              className="font-mono text-base font-semibold tabular-nums"
            />

            {!isAmbiguous && quickPresets.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {quickPresets.map((preset, idx) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => {
                      setLocalError(null);
                      setPaidAmountInput(String(preset));
                    }}
                    className="min-h-[34px] rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle disabled:opacity-50 font-mono tabular-nums"
                  >
                    {idx === 0 && preset === subtotal ? 'Uang Pas' : formatIdr(preset)}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border bg-surface-subtle/60 px-3.5 py-2.5">
            <span className="text-xs font-medium text-ink-muted">Perkiraan Kembalian</span>
            <span
              className={
                changePreview >= 0
                  ? 'font-mono text-base font-bold text-accent tabular-nums'
                  : 'font-mono text-sm font-semibold text-danger tabular-nums'
              }
            >
              {changePreview >= 0
                ? formatIdr(changePreview)
                : isValidPaidInteger
                  ? `Kurang ${formatIdr(subtotal - parsedPaidAmount)}`
                  : '-'}
            </span>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              Batal
            </Button>
            <Button type="submit" disabled={isSubmitting || items.length === 0}>
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>Memproses transaksi...</span>
                </>
              ) : isAmbiguous ? (
                <>
                  <RefreshCw className="size-4" aria-hidden="true" />
                  <span>Coba Lagi dengan Kunci Sama</span>
                </>
              ) : (
                <span>Konfirmasi &amp; Bayar</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
