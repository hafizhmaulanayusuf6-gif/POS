import * as React from 'react';
import { Eye, Printer } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { PaginationBar } from '@/components/shared/PaginationBar';
import { StateCard } from '@/components/shared/StateCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, SearchInput } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { SaleReceiptDialog } from '@/features/cashier/SaleReceiptDialog';
import { TransactionDetailDialog } from '@/features/transactions/TransactionDetailDialog';
import {
  useCashierFilterOptionsQuery,
  useMemberFilterOptionsQuery,
  useTransactionsQuery,
} from '@/features/transactions/useTransactions';
import { formatIdr, formatJakartaDateTime, formatNumber } from '@/lib/format';
import {
  toSaleReceiptResult,
  type TransactionRecord,
} from '@/services/transactionService';
import type { CreateSaleResult } from '@/types/database.types';

const PAGE_SIZE = 10;

export function TransactionsPage() {
  const [invoiceInput, setInvoiceInput] = React.useState('');
  const [debouncedInvoice, setDebouncedInvoice] = React.useState('');
  const [startDate, setStartDate] = React.useState('');
  const [endDate, setEndDate] = React.useState('');
  const [cashierId, setCashierId] = React.useState('');
  const [memberFilterRaw, setMemberFilterRaw] = React.useState('all');
  const [sortDirection, setSortDirection] = React.useState<'desc' | 'asc'>('desc');
  const [page, setPage] = React.useState(1);

  const [detailTransaction, setDetailTransaction] = React.useState<TransactionRecord | null>(null);
  const [reprintReceipt, setReprintReceipt] = React.useState<CreateSaleResult | null>(null);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedInvoice(invoiceInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [invoiceInput]);

  const memberFilter: 'all' | 'unassigned' | number =
    memberFilterRaw === 'all' || memberFilterRaw === 'unassigned'
      ? memberFilterRaw
      : Number(memberFilterRaw);

  const transactionsQuery = useTransactionsQuery({
    invoiceSearch: debouncedInvoice,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    cashierId: cashierId || null,
    memberFilter,
    sortDirection,
    page,
    pageSize: PAGE_SIZE,
  });

  const cashiersQuery = useCashierFilterOptionsQuery();
  const membersQuery = useMemberFilterOptionsQuery();

  const items = transactionsQuery.data?.items ?? [];
  const totalCount = transactionsQuery.data?.totalCount ?? 0;

  const hasFilters =
    debouncedInvoice.length > 0 ||
    startDate.length > 0 ||
    endDate.length > 0 ||
    cashierId.length > 0 ||
    memberFilterRaw !== 'all' ||
    sortDirection !== 'desc';

  function resetFilters() {
    setInvoiceInput('');
    setDebouncedInvoice('');
    setStartDate('');
    setEndDate('');
    setCashierId('');
    setMemberFilterRaw('all');
    setSortDirection('desc');
    setPage(1);
  }

  function handleOpenReprint(tx: TransactionRecord) {
    setReprintReceipt(toSaleReceiptResult(tx));
  }

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <PageHeader
        title="Riwayat Transaksi"
        description="Telusuri catatan penjualan permanen, periksa detail snapshot item, dan cetak ulang struk resmi."
        meta={
          !transactionsQuery.isLoading && !transactionsQuery.isError ? (
            <span className="tabular-nums">Total {formatNumber(totalCount)} transaksi tercatat</span>
          ) : undefined
        }
      />

      <Card className="overflow-hidden">
        {/* Filter Toolbar */}
        <div className="space-y-3 border-b border-border p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <SearchInput
              value={invoiceInput}
              onChange={setInvoiceInput}
              label="Cari berdasarkan nomor invoice"
              placeholder="Cari nomor invoice (mis. INV-2026...)"
              className="lg:max-w-xs"
            />

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
              <div className="grid grid-cols-1 gap-2 sm:col-span-2 sm:flex sm:items-center">
                <label htmlFor="tx-start-date" className="sr-only">
                  Tanggal mulai (WIB)
                </label>
                <Input
                  id="tx-start-date"
                  type="date"
                  value={startDate}
                  onChange={(event) => {
                    setStartDate(event.target.value);
                    setPage(1);
                  }}
                  aria-label="Tanggal mulai transaksi"
                  className="min-w-0 sm:w-40 sm:min-h-[38px] text-xs sm:text-sm"
                />
                <span className="hidden text-xs text-ink-muted sm:inline">s.d.</span>
                <label htmlFor="tx-end-date" className="sr-only">
                  Tanggal akhir (WIB)
                </label>
                <Input
                  id="tx-end-date"
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(event) => {
                    setEndDate(event.target.value);
                    setPage(1);
                  }}
                  aria-label="Tanggal akhir transaksi"
                  className="min-w-0 sm:w-40 sm:min-h-[38px] text-xs sm:text-sm"
                />
              </div>

              <select
                aria-label="Filter kasir"
                value={cashierId}
                onChange={(event) => {
                  setCashierId(event.target.value);
                  setPage(1);
                }}
                className="flex min-h-[44px] sm:min-h-[38px] w-full lg:w-44 rounded-lg border border-border-strong/75 bg-surface px-3 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent"
              >
                <option value="">Semua kasir</option>
                {(cashiersQuery.data ?? []).map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter pelanggan"
                value={memberFilterRaw}
                onChange={(event) => {
                  setMemberFilterRaw(event.target.value);
                  setPage(1);
                }}
                className="flex min-h-[44px] sm:min-h-[38px] w-full lg:w-44 rounded-lg border border-border-strong/75 bg-surface px-3 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent"
              >
                <option value="all">Semua pelanggan</option>
                <option value="unassigned">Pembeli umum</option>
                {(membersQuery.data ?? []).map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Urutkan waktu transaksi"
                value={sortDirection}
                onChange={(event) => {
                  setSortDirection(event.target.value as 'desc' | 'asc');
                  setPage(1);
                }}
                className="flex min-h-[44px] sm:min-h-[38px] w-full lg:w-36 rounded-lg border border-border-strong/75 bg-surface px-3 text-sm text-ink transition-colors hover:border-border-strong focus-visible:border-accent"
              >
                <option value="desc">Terbaru</option>
                <option value="asc">Terlama</option>
              </select>
            </div>

            {hasFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                className="self-start lg:self-auto"
              >
                Reset
              </Button>
            )}
          </div>
        </div>

        {/* Content States */}
        {transactionsQuery.isLoading ? (
          <div className="space-y-3 p-4" role="status" aria-label="Memuat riwayat transaksi">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-4 rounded-lg border border-border p-3"
              >
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-4 w-44" />
                  <Skeleton className="h-3 w-36" />
                </div>
                <Skeleton className="h-8 w-28" />
              </div>
            ))}
          </div>
        ) : transactionsQuery.isError ? (
          <div className="p-4">
            <StateCard
              variant="error"
              title="Riwayat transaksi gagal dimuat"
              description={
                transactionsQuery.error instanceof Error
                  ? transactionsQuery.error.message
                  : 'Terjadi kendala saat mengambil data transaksi dari Supabase.'
              }
              actionLabel="Coba Lagi"
              onAction={() => void transactionsQuery.refetch()}
            />
          </div>
        ) : items.length === 0 ? (
          <div className="p-4">
            <StateCard
              variant="empty"
              title={hasFilters ? 'Transaksi tidak ditemukan' : 'Belum ada transaksi tercatat'}
              description={
                hasFilters
                  ? 'Coba ubah kata kunci invoice, rentang tanggal, kasir, atau filter pelanggan.'
                  : 'Transaksi yang diselesaikan melalui Kasir / POS akan muncul di sini.'
              }
              actionLabel={hasFilters ? 'Reset Filter' : undefined}
              onAction={hasFilters ? resetFilters : undefined}
            />
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Invoice</TableHead>
                    <TableHead>Waktu (WIB)</TableHead>
                    <TableHead>Kasir</TableHead>
                    <TableHead>Pelanggan</TableHead>
                    <TableHead className="w-24 text-right">Item</TableHead>
                    <TableHead className="w-36 text-right">Total</TableHead>
                    <TableHead className="w-44 text-right">Aksi</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((tx) => (
                    <TableRow key={tx.id}>
                      <TableCell className="font-mono text-xs font-semibold text-ink whitespace-nowrap">
                        {tx.invoiceNumber}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-ink-muted whitespace-nowrap tabular-nums">
                        {formatJakartaDateTime(tx.createdAt)}
                      </TableCell>
                      <TableCell className="max-w-[140px] truncate">{tx.cashierName}</TableCell>
                      <TableCell className="max-w-[150px] truncate">
                        {tx.memberName ?? 'Pembeli umum'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge variant="neutral" className="font-mono tabular-nums">
                          {formatNumber(tx.totalUnits)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono font-semibold text-ink whitespace-nowrap tabular-nums">
                        {formatIdr(tx.total)}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setDetailTransaction(tx)}
                            aria-label={`Detail transaksi ${tx.invoiceNumber}`}
                          >
                            <Eye className="size-3.5" aria-hidden="true" />
                            <span>Detail</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenReprint(tx)}
                            aria-label={`Cetak struk ${tx.invoiceNumber}`}
                          >
                            <Printer className="size-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Mobile Card List */}
            <ul className="divide-y divide-border md:hidden">
              {items.map((tx) => (
                <li key={tx.id} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-ink">
                        {tx.invoiceNumber}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-ink-muted tabular-nums">
                        {formatJakartaDateTime(tx.createdAt)} WIB
                      </p>
                    </div>
                    <p className="shrink-0 font-mono text-sm font-bold text-ink tabular-nums">
                      {formatIdr(tx.total)}
                    </p>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                    <span>
                      Kasir: <strong className="font-medium text-ink">{tx.cashierName}</strong>
                    </span>
                    <span>
                      {tx.memberName ?? 'Pembeli umum'} ({formatNumber(tx.totalUnits)} unit)
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDetailTransaction(tx)}
                    >
                      <Eye className="size-3.5" aria-hidden="true" />
                      <span>Detail</span>
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenReprint(tx)}
                    >
                      <Printer className="size-3.5" aria-hidden="true" />
                      <span>Cetak Struk</span>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>

            <PaginationBar
              page={page}
              pageSize={PAGE_SIZE}
              totalCount={totalCount}
              onPageChange={setPage}
              itemLabel="transaksi"
            />
          </>
        )}
      </Card>

      <TransactionDetailDialog
        transaction={detailTransaction}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDetailTransaction(null);
        }}
        onReprint={handleOpenReprint}
      />

      <SaleReceiptDialog
        receipt={reprintReceipt}
        mode="reprint"
        onNewTransaction={() => setReprintReceipt(null)}
      />
    </div>
  );
}
