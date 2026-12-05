import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ReceiptText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { SearchInput } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { StateCard } from '@/components/shared/StateCard';
import { SaleReceiptDialog } from '@/features/cashier/SaleReceiptDialog';
import { formatIdr, formatJakartaDateTime } from '@/lib/format';
import type { CreateSaleResult } from '@/types/database.types';
import type { RecentOrder } from '@/types/domain';

function recentOrderToReceipt(order: RecentOrder): CreateSaleResult {
  return {
    success: true,
    idempotent_replay: false,
    order_id: order.id,
    invoice_number: order.invoiceNumber,
    cashier_id: '',
    cashier_name: order.cashierName,
    member: order.customerName ? { id: 0, name: order.customerName } : null,
    total: order.total,
    paid_amount: order.paidAmount,
    change_amount: Math.max(0, order.paidAmount - order.total),
    created_at: order.createdAt,
    items: order.items.map((item, idx) => ({
      id: Number(item.id) || idx + 1,
      product_id: idx + 1,
      product_name: item.productName,
      price: item.price,
      quantity: item.quantity,
      subtotal: item.subtotal,
    })),
  };
}

interface RecentOrdersCardProps {
  orders: RecentOrder[];
}

export function RecentOrdersCard({ orders }: RecentOrdersCardProps) {
  const [search, setSearch] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<RecentOrder | null>(null);

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return orders;
    return orders.filter((order) => {
      const customer = (order.customerName ?? 'Pembeli umum').toLowerCase();
      return (
        order.invoiceNumber.toLowerCase().includes(query) ||
        customer.includes(query) ||
        order.items.some((item) => item.productName.toLowerCase().includes(query))
      );
    });
  }, [orders, search]);

  return (
    <>
      <Card className="flex h-full flex-col">
        <CardHeader className="gap-3">
          <div className="min-w-0">
            <CardTitle>Transaksi Terbaru</CardTitle>
            <CardDescription>Lima transaksi terakhir yang tercatat di kasir.</CardDescription>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/transactions">Lihat Semua</Link>
          </Button>
        </CardHeader>

        <CardContent className="flex flex-1 flex-col gap-3">
          {orders.length > 0 && (
            <SearchInput
              label="Cari transaksi terbaru"
              value={search}
              onChange={setSearch}
              placeholder="Cari invoice, pelanggan, atau produk..."
            />
          )}

          {orders.length === 0 ? (
            <StateCard
              variant="empty"
              title="Belum ada transaksi tercatat"
              description="Transaksi yang selesai diproses di kasir akan muncul secara otomatis di daftar ini."
            />
          ) : filteredOrders.length === 0 ? (
            <StateCard
              variant="empty"
              title="Transaksi tidak ditemukan"
              description={`Tidak ada transaksi terbaru yang cocok dengan kata kunci "${search}".`}
              actionLabel="Hapus pencarian"
              onAction={() => setSearch('')}
            />
          ) : (
            <>
              {/* Desktop and tablet table */}
              <div className="hidden md:block -mx-5 border-t border-border">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-5 pr-3">Nomor Invoice</TableHead>
                      <TableHead className="px-3">Waktu (WIB)</TableHead>
                      <TableHead className="px-3">Kasir</TableHead>
                      <TableHead className="px-3">Pelanggan</TableHead>
                      <TableHead className="px-3 text-right">Total Belanja</TableHead>
                      <TableHead className="pl-3 pr-5 text-right">Struk</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredOrders.map((order) => (
                      <TableRow key={order.id}>
                        <TableCell className="pl-5 pr-3 font-mono text-xs font-semibold text-ink whitespace-nowrap">
                          {order.invoiceNumber}
                        </TableCell>
                        <TableCell className="px-3 font-mono text-xs text-ink-muted whitespace-nowrap tabular-nums">
                          {formatJakartaDateTime(order.createdAt)}
                        </TableCell>
                        <TableCell className="px-3 max-w-[120px] truncate text-xs text-ink-muted">
                          {order.cashierName}
                        </TableCell>
                        <TableCell className="px-3 max-w-[140px] truncate">
                          {order.customerName ?? 'Pembeli umum'}
                        </TableCell>
                        <TableCell className="px-3 text-right font-mono font-semibold text-ink whitespace-nowrap tabular-nums">
                          {formatIdr(order.total)}
                        </TableCell>
                        <TableCell className="pl-3 pr-5 text-right whitespace-nowrap">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="px-2.5"
                            onClick={() => setSelectedOrder(order)}
                            aria-label={`Lihat struk ${order.invoiceNumber}`}
                          >
                            <ReceiptText className="size-3.5" aria-hidden="true" />
                            <span>Struk</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile card list (zero horizontal scroll) */}
              <ul className="flex flex-col divide-y divide-border md:hidden">
                {filteredOrders.map((order) => (
                  <li key={order.id} className="flex flex-col gap-2 py-3 first:pt-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-semibold text-ink">
                          {order.invoiceNumber}
                        </p>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {order.customerName ?? 'Pembeli umum'} · Kasir {order.cashierName} ·{' '}
                          <span className="font-mono tabular-nums">
                            {formatJakartaDateTime(order.createdAt)}
                          </span>
                        </p>
                      </div>
                      <p className="shrink-0 font-mono text-sm font-semibold text-ink tabular-nums">
                        {formatIdr(order.total)}
                      </p>
                    </div>
                    <div className="flex justify-end">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedOrder(order)}
                        aria-label={`Lihat struk ${order.invoiceNumber}`}
                      >
                        <ReceiptText className="size-3.5" aria-hidden="true" />
                        <span>Lihat Struk</span>
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>

      <SaleReceiptDialog
        receipt={selectedOrder ? recentOrderToReceipt(selectedOrder) : null}
        mode="reprint"
        onNewTransaction={() => setSelectedOrder(null)}
      />
    </>
  );
}
