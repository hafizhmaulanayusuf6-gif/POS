import { AlertTriangle, Minus, Plus, RefreshCw, ShoppingBag, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MemberSelector } from '@/features/cashier/MemberSelector';
import {
  calculateCartSummary,
  type PendingCheckoutAttempt,
  type PosCartItem,
} from '@/features/cashier/posStore';
import { formatIdr, formatNumber } from '@/lib/format';
import type { PosActiveMember } from '@/services/checkoutService';

interface CartPanelProps {
  items: PosCartItem[];
  selectedMember: PosActiveMember | null;
  pendingAttempt: PendingCheckoutAttempt | null;
  onSelectMember: (member: PosActiveMember | null) => void;
  onIncrement: (productId: number) => void;
  onDecrement: (productId: number) => void;
  onRemove: (productId: number) => void;
  onClearCart: () => void;
  onProceedToPayment: () => void;
  onRetryAmbiguous: () => void;
  onAbandonAmbiguous: () => void;
}

export function CartPanel({
  items,
  selectedMember,
  pendingAttempt,
  onSelectMember,
  onIncrement,
  onDecrement,
  onRemove,
  onClearCart,
  onProceedToPayment,
  onRetryAmbiguous,
  onAbandonAmbiguous,
}: CartPanelProps) {
  const { totalUnits, subtotal } = calculateCartSummary(items);
  const isSubmitting = pendingAttempt?.status === 'submitting';
  const isAmbiguous = pendingAttempt?.status === 'ambiguous_network_error';
  const isLocked = isSubmitting || isAmbiguous;

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3.5">
        <div className="flex items-center gap-2">
          <ShoppingBag className="size-4 text-accent" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink">Keranjang Belanja</h2>
        </div>
        {items.length > 0 && !isLocked && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onClearCart}
            className="h-8 min-h-[32px] px-2 text-xs text-danger hover:bg-danger-soft hover:text-danger"
          >
            Kosongkan
          </Button>
        )}
      </div>

      {/* Ambiguous network reconciliation alert */}
      {isAmbiguous && pendingAttempt && (
        <div
          role="alert"
          className="border-b border-warning-border bg-warning-soft px-4 py-3 text-xs text-warning space-y-2"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">Status transaksi belum terkonfirmasi</p>
              <p className="mt-0.5 leading-relaxed">
                {pendingAttempt.lastError ??
                  'Gangguan jaringan terjadi saat checkout. Coba ulangi dengan kunci yang sama agar transaksi tidak tercatat ganda.'}
              </p>
              <p className="mt-1 font-mono text-[11px]">
                Ref kunci: {pendingAttempt.idempotencyKey.slice(0, 8)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={onRetryAmbiguous}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>Coba Lagi Transaksi</span>
            </Button>
            <Button variant="outline" size="sm" onClick={onAbandonAmbiguous}>
              Batalkan Kunci
            </Button>
          </div>
        </div>
      )}

      {/* Optional Active Member Selector */}
      <div className="border-b border-border px-4 py-3">
        <MemberSelector
          selectedMember={selectedMember}
          onSelectMember={onSelectMember}
          disabled={isLocked}
        />
      </div>

      {/* Cart Items */}
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <div className="flex size-11 items-center justify-center rounded-xl border border-dashed border-border-strong/50 bg-canvas text-ink-muted">
              <ShoppingBag className="size-5" aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-medium text-ink">Keranjang masih kosong</p>
            <p className="mt-1 max-w-[240px] text-xs text-ink-muted">
              Pilih produk dari katalog di sebelah kiri untuk mulai transaksi.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {items.map((item) => {
              const lineSubtotal = item.price * item.quantity;
              return (
                <li key={item.productId} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{item.name}</p>
                      <p className="mt-0.5 font-mono text-xs text-ink-muted tabular-nums">
                        {formatIdr(item.price)} / unit (stok {formatNumber(item.maxStock)})
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() => onRemove(item.productId)}
                      aria-label={`Hapus ${item.name} dari keranjang`}
                      className="flex size-8 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger disabled:opacity-50"
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-3">
                    <div className="inline-flex items-center rounded-lg border border-border bg-canvas">
                      <button
                        type="button"
                        disabled={isLocked || item.quantity <= 1}
                        onClick={() => onDecrement(item.productId)}
                        aria-label={`Kurangi jumlah ${item.name}`}
                        className="flex size-8 items-center justify-center rounded-l-lg text-ink transition-colors hover:bg-surface-subtle disabled:opacity-40"
                      >
                        <Minus className="size-3.5" aria-hidden="true" />
                      </button>
                      <span
                        aria-label={`Jumlah ${item.name}`}
                        className="min-w-[36px] text-center font-mono text-xs font-semibold text-ink tabular-nums"
                      >
                        {formatNumber(item.quantity)}
                      </span>
                      <button
                        type="button"
                        disabled={isLocked || item.quantity >= item.maxStock}
                        onClick={() => onIncrement(item.productId)}
                        aria-label={`Tambah jumlah ${item.name}`}
                        className="flex size-8 items-center justify-center rounded-r-lg text-ink transition-colors hover:bg-surface-subtle disabled:opacity-40"
                      >
                        <Plus className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                      {formatIdr(lineSubtotal)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Footer Totals + Checkout Button */}
      <div className="border-t border-border bg-canvas/70 px-4 py-3.5 space-y-3">
        <dl className="space-y-1 text-sm tabular-nums">
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <dt>Total Item</dt>
            <dd className="font-mono font-medium text-ink">{formatNumber(totalUnits)} unit</dd>
          </div>
          <div className="flex items-center justify-between pt-1">
            <dt className="font-semibold text-ink">Total Belanja</dt>
            <dd className="font-mono text-lg font-bold text-accent">{formatIdr(subtotal)}</dd>
          </div>
        </dl>

        <Button
          size="lg"
          className="w-full"
          disabled={items.length === 0 || isLocked}
          onClick={onProceedToPayment}
        >
          <span>{isSubmitting ? 'Memproses transaksi...' : 'Lanjut ke Pembayaran'}</span>
        </Button>
      </div>
    </div>
  );
}
