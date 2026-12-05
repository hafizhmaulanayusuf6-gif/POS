import {
  enumerateYmdDates,
  formatYmdLabels,
  getJakartaDateKey,
  resolveJakartaPeriod,
  type JakartaDateRange,
} from '@/lib/dateRange';
import { normalizeSupabaseError } from '@/lib/errors';
import { getSupabaseClient, type TypedSupabaseClient } from '@/lib/supabase';
import {
  listTransactions,
  mapRawOrderToTransaction,
  ORDER_WITH_RELATIONS_SELECT,
  type RawOrderQueryRow,
  type TransactionRecord,
} from '@/services/transactionService';
import type { DashboardData, OutOfStockProduct, RecentOrder, TopProductStat } from '@/types/domain';

export interface DailyReportPoint {
  date: string;
  dayLabel: string;
  shortDate: string;
  fullDate: string;
  total: number;
  transactionCount: number;
}

export interface TopSellingProductReport {
  productId: number;
  productName: string;
  totalQuantity: number;
  totalRevenue: number;
}

export interface SalesReportSummary {
  range: JakartaDateRange;
  totalRevenue: number;
  totalTransactions: number;
  averageTransactionValue: number;
  totalItemsSold: number;
  dailySeries: DailyReportPoint[];
  topProducts: TopSellingProductReport[];
  transactions: TransactionRecord[];
}

const REPORT_BATCH_SIZE = 500;
const MAX_REPORT_BATCHES = 40; // Up to 20,000 orders per selected period.

/**
 * Fetches all orders strictly within a bounded WIB date range using deterministic
 * batch pagination and order-ID deduplication so aggregate totals never truncate
 * at page 1 and never double-count concurrent inserts.
 */
export async function fetchOrdersInDateRange(
  range: Pick<JakartaDateRange, 'startUtcIso' | 'endExclusiveUtcIso'>,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<TransactionRecord[]> {
  const deduped = new Map<number, TransactionRecord>();

  for (let batch = 0; batch < MAX_REPORT_BATCHES; batch += 1) {
    const from = batch * REPORT_BATCH_SIZE;
    const to = from + REPORT_BATCH_SIZE - 1;

    const { data, error } = await client
      .from('orders')
      .select(ORDER_WITH_RELATIONS_SELECT)
      .gte('created_at', range.startUtcIso)
      .lt('created_at', range.endExclusiveUtcIso)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to);

    if (error) {
      throw normalizeSupabaseError(error, 'Data laporan penjualan gagal dimuat.');
    }

    const rows = (data ?? []) as unknown as RawOrderQueryRow[];
    for (const raw of rows) {
      const mapped = mapRawOrderToTransaction(raw);
      deduped.set(mapped.id, mapped);
    }

    if (rows.length < REPORT_BATCH_SIZE) {
      break;
    }
  }

  return [...deduped.values()];
}

/**
 * Pure aggregation strictly from historical orders + order_items snapshots.
 */
export function aggregateSalesReport(
  transactions: TransactionRecord[],
  range: JakartaDateRange,
): SalesReportSummary {
  const uniqueMap = new Map<number, TransactionRecord>();
  for (const tx of transactions) {
    uniqueMap.set(tx.id, tx);
  }
  const uniqueTxs = [...uniqueMap.values()];

  let totalRevenue = 0;
  let totalItemsSold = 0;

  const dailyBuckets = new Map<string, { total: number; transactionCount: number }>();
  for (const ymd of enumerateYmdDates(range.startDate, range.endDate)) {
    dailyBuckets.set(ymd, { total: 0, transactionCount: 0 });
  }

  const productBuckets = new Map<
    number,
    { productId: number; productName: string; totalQuantity: number; totalRevenue: number }
  >();

  for (const tx of uniqueTxs) {
    totalRevenue += tx.total;

    const dayKey = getJakartaDateKey(tx.createdAt);
    const bucket = dailyBuckets.get(dayKey);
    if (bucket) {
      bucket.total += tx.total;
      bucket.transactionCount += 1;
    }

    for (const item of tx.items) {
      totalItemsSold += item.quantity;
      const existing = productBuckets.get(item.productId);
      if (existing) {
        existing.totalQuantity += item.quantity;
        existing.totalRevenue += item.subtotal;
      } else {
        productBuckets.set(item.productId, {
          productId: item.productId,
          productName: item.productName,
          totalQuantity: item.quantity,
          totalRevenue: item.subtotal,
        });
      }
    }
  }

  const totalTransactions = uniqueTxs.length;
  const averageTransactionValue =
    totalTransactions > 0 ? Math.round(totalRevenue / totalTransactions) : 0;

  const dailySeries: DailyReportPoint[] = [...dailyBuckets.entries()].map(([date, stats]) => {
    const labels = formatYmdLabels(date);
    return {
      date,
      dayLabel: labels.dayLabel,
      shortDate: labels.shortDate,
      fullDate: labels.fullDate,
      total: stats.total,
      transactionCount: stats.transactionCount,
    };
  });

  const topProducts = [...productBuckets.values()].sort(
    (a, b) => b.totalQuantity - a.totalQuantity || b.totalRevenue - a.totalRevenue,
  );

  return {
    range,
    totalRevenue,
    totalTransactions,
    averageTransactionValue,
    totalItemsSold,
    dailySeries,
    topProducts,
    transactions: uniqueTxs,
  };
}

export async function fetchSalesReport(
  range: JakartaDateRange,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<SalesReportSummary> {
  const transactions = await fetchOrdersInDateRange(range, client);
  return aggregateSalesReport(transactions, range);
}

interface RawOutOfStockRow {
  id: number;
  name: string;
  price: number;
  stock: number;
  categories?: { name: string } | Array<{ name: string }> | null;
}

export async function fetchDashboardSummary(
  client: TypedSupabaseClient = getSupabaseClient(),
  now: Date = new Date(),
): Promise<DashboardData> {
  const last7Range = resolveJakartaPeriod('last7days', undefined, now);
  const todayKey = getJakartaDateKey(now);

  const [
    last7Orders,
    recentOrdersPage,
    productsCountRes,
    membersCountRes,
    outOfStockRes,
  ] = await Promise.all([
    fetchOrdersInDateRange(last7Range, client),
    listTransactions({ page: 1, pageSize: 5, sortDirection: 'desc' }, client),
    client.from('products').select('id', { count: 'exact', head: true }),
    client.from('members').select('id', { count: 'exact', head: true }),
    client
      .from('products')
      .select('id, name, price, stock, categories(name)', { count: 'exact' })
      .eq('stock', 0)
      .order('name', { ascending: true })
      .limit(5),
  ]);

  if (productsCountRes.error) {
    throw normalizeSupabaseError(productsCountRes.error, 'Ringkasan produk gagal dimuat.');
  }
  if (membersCountRes.error) {
    throw normalizeSupabaseError(membersCountRes.error, 'Ringkasan member gagal dimuat.');
  }
  if (outOfStockRes.error) {
    throw normalizeSupabaseError(outOfStockRes.error, 'Daftar stok habis gagal dimuat.');
  }

  const report = aggregateSalesReport(last7Orders, last7Range);
  const todayBucket = report.dailySeries.find((day) => day.date === todayKey);

  const recentOrders: RecentOrder[] = recentOrdersPage.items.map((tx) => ({
    id: tx.id,
    invoiceNumber: tx.invoiceNumber,
    createdAt: tx.createdAt,
    customerName: tx.memberName,
    cashierName: tx.cashierName,
    total: tx.total,
    paidAmount: tx.paidAmount,
    items: tx.items.map((item) => ({
      id: String(item.id),
      productName: item.productName,
      price: item.price,
      quantity: item.quantity,
      subtotal: item.subtotal,
    })),
  }));

  const topProducts: TopProductStat[] = report.topProducts.slice(0, 5).map((item) => ({
    productId: item.productId,
    productName: item.productName,
    categoryName: '7 hari terakhir',
    totalQuantity: item.totalQuantity,
  }));

  const rawOutOfStock = (outOfStockRes.data ?? []) as unknown as RawOutOfStockRow[];
  const outOfStockProducts: OutOfStockProduct[] = rawOutOfStock.map((row) => {
    const catName = Array.isArray(row.categories)
      ? (row.categories[0]?.name ?? 'Tanpa kategori')
      : (row.categories?.name ?? 'Tanpa kategori');
    return {
      id: row.id,
      name: row.name,
      categoryName: catName,
      price: Number(row.price),
      stock: 0,
    };
  });

  return {
    todaySales: todayBucket?.total ?? 0,
    todayTransactions: todayBucket?.transactionCount ?? 0,
    totalProducts: productsCountRes.count ?? 0,
    totalMembers: membersCountRes.count ?? 0,
    outOfStockCount: outOfStockRes.count ?? outOfStockProducts.length,
    dailySales: report.dailySeries.map((day) => ({
      date: day.date,
      dayLabel: day.dayLabel,
      shortDate: day.shortDate,
      fullDate: day.fullDate,
      total: day.total,
    })),
    recentOrders,
    topProducts,
    outOfStockProducts,
  };
}
