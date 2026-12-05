import * as React from 'react';
import { Mail, MapPin, Pencil, Phone, ReceiptText } from 'lucide-react';
import { PaginationBar } from '@/components/shared/PaginationBar';
import { StateCard } from '@/components/shared/StateCard';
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
import { Skeleton } from '@/components/ui/skeleton';
import {
  useMemberOrdersQuery,
  useMemberOrderSummaryQuery,
} from '@/features/members/useMembers';
import { formatIdr, formatJakartaDateTime, formatNumber } from '@/lib/format';
import type { MemberWithOrderCount } from '@/services/memberService';

const ORDERS_PAGE_SIZE = 5;

interface MemberDetailDialogProps {
  member: MemberWithOrderCount | null;
  onOpenChange: (open: boolean) => void;
  onEdit?: (member: MemberWithOrderCount) => void;
}

export function MemberDetailDialog({
  member,
  onOpenChange,
  onEdit,
}: MemberDetailDialogProps) {
  const [ordersPage, setOrdersPage] = React.useState(1);

  React.useEffect(() => {
    setOrdersPage(1);
  }, [member?.id]);

  const summaryQuery = useMemberOrderSummaryQuery(member?.id ?? null);
  const ordersQuery = useMemberOrdersQuery(member?.id ?? null, ordersPage, ORDERS_PAGE_SIZE);

  const summary = summaryQuery.data;
  const orderItems = ordersQuery.data?.items ?? [];
  const totalOrders = ordersQuery.data?.totalCount ?? 0;

  return (
    <Dialog open={Boolean(member)} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        {member && (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle>{member.name}</DialogTitle>
                <Badge variant={member.status === 'aktif' ? 'success' : 'neutral'}>
                  {member.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                </Badge>
              </div>
              <DialogDescription>
                Informasi pelanggan dan ringkasan riwayat transaksi dari database.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-5">
              {/* Contact & Address */}
              <div className="rounded-lg border border-border bg-canvas p-4 space-y-2.5 text-sm">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="flex items-center gap-2 text-ink">
                    <Phone className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
                    <span className="font-mono text-xs sm:text-sm tabular-nums">{member.phone}</span>
                  </div>
                  <div className="flex items-center gap-2 text-ink min-w-0">
                    <Mail className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
                    <span className="truncate text-xs sm:text-sm">{member.email}</span>
                  </div>
                </div>
                <div className="flex items-start gap-2 text-ink">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-ink-muted" aria-hidden="true" />
                  <p className="whitespace-pre-wrap text-xs sm:text-sm leading-relaxed">
                    {member.address}
                  </p>
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-border pt-2.5 text-[11px] text-ink-muted font-mono tabular-nums">
                  <span>Terdaftar: {formatJakartaDateTime(member.created_at)} WIB</span>
                  <span>Diperbarui: {formatJakartaDateTime(member.updated_at)} WIB</span>
                </div>
              </div>

              {/* Order Summary Metrics */}
              <div>
                <h3 className="mb-2.5 text-xs font-semibold tracking-[0.04em] text-ink-muted uppercase">
                  Ringkasan Transaksi
                </h3>
                {summaryQuery.isLoading ? (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Skeleton className="h-[74px] w-full rounded-lg" />
                    <Skeleton className="h-[74px] w-full rounded-lg" />
                    <Skeleton className="h-[74px] w-full rounded-lg" />
                  </div>
                ) : summaryQuery.isError ? (
                  <StateCard
                    variant="error"
                    title="Ringkasan transaksi gagal dimuat"
                    description={
                      summaryQuery.error instanceof Error
                        ? summaryQuery.error.message
                        : 'Gagal mengambil ringkasan transaksi member.'
                    }
                    actionLabel="Coba Lagi"
                    onAction={() => void summaryQuery.refetch()}
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-lg border border-border bg-surface p-3">
                      <p className="text-xs text-ink-muted">Total Transaksi</p>
                      <p className="mt-1 font-mono text-base font-semibold text-ink tabular-nums">
                        {formatNumber(summary?.totalTransactions ?? 0)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-surface p-3">
                      <p className="text-xs text-ink-muted">Total Nominal Belanja</p>
                      <p className="mt-1 font-mono text-base font-semibold text-accent tabular-nums">
                        {formatIdr(summary?.totalSpending ?? 0)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-surface p-3">
                      <p className="text-xs text-ink-muted">Transaksi Terakhir</p>
                      <p className="mt-1 font-mono text-xs sm:text-sm font-semibold text-ink tabular-nums">
                        {summary?.lastTransactionAt
                          ? `${formatJakartaDateTime(summary.lastTransactionAt)} WIB`
                          : 'Belum ada'}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Paginated Order History */}
              <div>
                <div className="mb-2.5 flex items-center gap-2">
                  <ReceiptText className="size-4 text-accent" aria-hidden="true" />
                  <h3 className="text-xs font-semibold tracking-[0.04em] text-ink-muted uppercase">
                    Riwayat Transaksi
                  </h3>
                </div>

                <div className="overflow-hidden rounded-lg border border-border bg-surface">
                  {ordersQuery.isLoading ? (
                    <div className="space-y-2.5 p-3" role="status" aria-label="Memuat riwayat transaksi">
                      {Array.from({ length: 3 }).map((_, idx) => (
                        <Skeleton key={idx} className="h-12 w-full rounded-md" />
                      ))}
                    </div>
                  ) : ordersQuery.isError ? (
                    <div className="p-3">
                      <StateCard
                        variant="error"
                        title="Riwayat transaksi gagal dimuat"
                        description={
                          ordersQuery.error instanceof Error
                            ? ordersQuery.error.message
                            : 'Gagal mengambil riwayat transaksi dari Supabase.'
                        }
                        actionLabel="Coba Lagi"
                        onAction={() => void ordersQuery.refetch()}
                      />
                    </div>
                  ) : orderItems.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs sm:text-sm text-ink-muted">
                      Member ini belum memiliki riwayat transaksi tercatat.
                    </div>
                  ) : (
                    <>
                      <ul className="divide-y divide-border">
                        {orderItems.map((order) => (
                          <li
                            key={order.id}
                            className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0">
                              <p className="font-mono text-xs sm:text-sm font-semibold text-ink tabular-nums">
                                {order.invoice_number}
                              </p>
                              <p className="font-mono text-[11px] text-ink-muted tabular-nums">
                                {formatJakartaDateTime(order.created_at)} WIB
                              </p>
                            </div>
                            <div className="flex items-baseline justify-between gap-4 sm:flex-col sm:items-end sm:gap-0.5">
                              <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                                {formatIdr(order.total)}
                              </span>
                              <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                                Bayar {formatIdr(order.paid_amount)}
                              </span>
                            </div>
                          </li>
                        ))}
                      </ul>

                      <PaginationBar
                        page={ordersPage}
                        pageSize={ORDERS_PAGE_SIZE}
                        totalCount={totalOrders}
                        onPageChange={setOrdersPage}
                        itemLabel="transaksi"
                      />
                    </>
                  )}
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Tutup
              </Button>
              {onEdit && (
                <Button
                  onClick={() => {
                    onOpenChange(false);
                    onEdit(member);
                  }}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  <span>Edit Member</span>
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
