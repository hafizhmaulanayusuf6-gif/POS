import {
  enumerateYmdDates,
  formatYmdLabels,
  getJakartaDateKey,
  resolveJakartaPeriod,
  type JakartaDateRange,
} from '@/lib/dateRange';
import { normalizeSupabaseError } from '@/lib/errors';
import { getSupabaseClient, type TypedSupabaseClient } from '@/lib/supabase';
import type { ProductStockFilter } from '@/services/productService';
import {
  listTransactions,
  mapRawOrderToTransaction,
  ORDER_WITH_RELATIONS_SELECT,
  type RawOrderQueryRow,
  type TransactionRecord,
} from '@/services/transactionService';
import type { MemberStatus } from '@/types/database.types';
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

export interface ProductReportParams {
  search?: string;
  categoryId?: number | null;
  stockStatus?: ProductStockFilter;
}

export interface ProductReportItem {
  id: number;
  name: string;
  categoryId: number;
  categoryName: string;
  price: number;
  stock: number;
  estimatedInventoryValue: number;
  status: 'tersedia' | 'habis';
}

export interface ProductReportSummary {
  totalProducts: number;
  availableProducts: number;
  outOfStockProducts: number;
  totalCategories: number;
  totalStockUnits: number;
  estimatedInventoryValue: number;
  items: ProductReportItem[];
}

export interface MemberReportParams {
  search?: string;
  status?: 'all' | MemberStatus;
  range: JakartaDateRange;
}

export interface MemberReportItem {
  id: number;
  name: string;
  phone: string;
  email: string;
  address: string;
  status: MemberStatus;
  created_at: string;
  updated_at: string;
  totalTransactions: number;
  totalSpending: number;
  averageTransaction: number;
  totalItemsBought: number;
  lastTransactionAt: string | null;
}

export interface MemberReportSummary {
  range: JakartaDateRange;
  totalMembers: number;
  activeMembers: number;
  inactiveMembers: number;
  membersWithTransactions: number;
  totalMemberTransactions: number;
  totalMemberSpending: number;
  items: MemberReportItem[];
}

const REPORT_BATCH_SIZE = 500;
const MAX_REPORT_BATCHES = 40; // Defensive cap: up to 20,000 rows per bounded report query.

function sanitizePostgrestOrTerm(raw: string): string {
  return raw.replace(/[,()]/g, ' ').replace(/\s+/g, ' ').trim();
}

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

interface RawProductReportRow {
  id: number;
  name: string;
  category_id: number;
  price: number;
  stock: number;
  categories?: { id: number; name: string } | Array<{ id: number; name: string }> | null;
}

/**
 * Pure aggregation for Product Inventory Report using SUM(price * stock) selling price estimate.
 */
export function aggregateProductReport(
  rows: RawProductReportRow[],
  totalCategories: number,
): ProductReportSummary {
  const deduped = new Map<number, ProductReportItem>();

  for (const row of rows) {
    const categoryName = Array.isArray(row.categories)
      ? (row.categories[0]?.name ?? 'Tanpa kategori')
      : (row.categories?.name ?? 'Tanpa kategori');
    const price = Number(row.price);
    const stock = Number(row.stock);

    deduped.set(row.id, {
      id: Number(row.id),
      name: row.name,
      categoryId: Number(row.category_id),
      categoryName,
      price,
      stock,
      estimatedInventoryValue: price * stock,
      status: stock > 0 ? 'tersedia' : 'habis',
    });
  }

  const items = [...deduped.values()];
  let availableProducts = 0;
  let outOfStockProducts = 0;
  let totalStockUnits = 0;
  let estimatedInventoryValue = 0;

  for (const item of items) {
    if (item.stock > 0) availableProducts += 1;
    else outOfStockProducts += 1;
    totalStockUnits += item.stock;
    estimatedInventoryValue += item.estimatedInventoryValue;
  }

  return {
    totalProducts: items.length,
    availableProducts,
    outOfStockProducts,
    totalCategories,
    totalStockUnits,
    estimatedInventoryValue,
    items,
  };
}

export async function fetchProductReport(
  params: ProductReportParams = {},
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<ProductReportSummary> {
  const cleanSearch = sanitizePostgrestOrTerm(params.search ?? '');
  const categoryId = params.categoryId ?? null;
  const stockStatus = params.stockStatus ?? 'all';

  const [categoryCountRes, productRows] = await Promise.all([
    client.from('categories').select('id', { count: 'exact', head: true }),
    (async () => {
      const collected: RawProductReportRow[] = [];

      for (let batch = 0; batch < MAX_REPORT_BATCHES; batch += 1) {
        const from = batch * REPORT_BATCH_SIZE;
        const to = from + REPORT_BATCH_SIZE - 1;

        let query = client
          .from('products')
          .select('id, name, category_id, price, stock, categories(id, name)')
          .order('name', { ascending: true })
          .order('id', { ascending: true });

        if (cleanSearch.length > 0) {
          query = query.or(`name.ilike.%${cleanSearch}%,description.ilike.%${cleanSearch}%`);
        }

        if (categoryId && categoryId > 0) {
          query = query.eq('category_id', categoryId);
        }

        if (stockStatus === 'available') {
          query = query.gt('stock', 0);
        } else if (stockStatus === 'out_of_stock') {
          query = query.eq('stock', 0);
        }

        const { data, error } = await query.range(from, to);
        if (error) {
          throw normalizeSupabaseError(error, 'Laporan produk gagal dimuat.');
        }

        const rows = (data ?? []) as unknown as RawProductReportRow[];
        collected.push(...rows);

        if (rows.length < REPORT_BATCH_SIZE) {
          break;
        }
      }

      return collected;
    })(),
  ]);

  if (categoryCountRes.error) {
    throw normalizeSupabaseError(categoryCountRes.error, 'Jumlah kategori gagal dimuat.');
  }

  return aggregateProductReport(productRows, categoryCountRes.count ?? 0);
}

export interface RawMemberReportRow {
  id: number;
  name: string;
  phone: string;
  email: string;
  address: string;
  status: MemberStatus;
  created_at: string;
  updated_at: string;
}

export interface RawMemberOrderSnapshotRow {
  id: number;
  member_id: number | null;
  total: number;
  created_at: string;
  order_items?: Array<{ id: number; quantity: number; subtotal: number }> | null;
}

/**
 * Pure aggregation for Member Report strictly from historical orders + order_items snapshots.
 */
export function aggregateMemberReport(
  members: RawMemberReportRow[],
  orders: RawMemberOrderSnapshotRow[],
  range: JakartaDateRange,
): MemberReportSummary {
  const uniqueMembers = new Map<number, RawMemberReportRow>();
  for (const m of members) {
    uniqueMembers.set(Number(m.id), m);
  }

  const uniqueOrders = new Map<
    number,
    {
      id: number;
      member_id: number;
      total: number;
      created_at: string;
      itemsById: Map<number, { quantity: number; subtotal: number }>;
    }
  >();

  for (const order of orders) {
    if (order.member_id === null) continue;
    const orderId = Number(order.id);
    const existing = uniqueOrders.get(orderId) ?? {
      id: orderId,
      member_id: Number(order.member_id),
      total: Number(order.total),
      created_at: order.created_at,
      itemsById: new Map<number, { quantity: number; subtotal: number }>(),
    };

    for (const item of order.order_items ?? []) {
      existing.itemsById.set(Number(item.id), {
        quantity: Number(item.quantity),
        subtotal: Number(item.subtotal),
      });
    }

    uniqueOrders.set(orderId, existing);
  }

  const statsByMember = new Map<
    number,
    {
      totalTransactions: number;
      totalSpending: number;
      totalItemsBought: number;
      lastTransactionAt: string | null;
    }
  >();

  for (const order of uniqueOrders.values()) {
    const memberId = order.member_id;
    if (!uniqueMembers.has(memberId)) continue;

    // Prefer snapshot subtotal sum from order_items when present; fallback to immutable order.total.
    let orderSnapshotTotal = 0;
    let orderUnits = 0;
    for (const item of order.itemsById.values()) {
      orderSnapshotTotal += item.subtotal;
      orderUnits += item.quantity;
    }

    const authoritativeTotal = order.itemsById.size > 0 ? orderSnapshotTotal : order.total;
    const current = statsByMember.get(memberId) ?? {
      totalTransactions: 0,
      totalSpending: 0,
      totalItemsBought: 0,
      lastTransactionAt: null,
    };

    current.totalTransactions += 1;
    current.totalSpending += authoritativeTotal;
    current.totalItemsBought += orderUnits;
    if (!current.lastTransactionAt || order.created_at > current.lastTransactionAt) {
      current.lastTransactionAt = order.created_at;
    }

    statsByMember.set(memberId, current);
  }

  const items: MemberReportItem[] = [];
  let activeMembers = 0;
  let inactiveMembers = 0;
  let membersWithTransactions = 0;
  let totalMemberTransactions = 0;
  let totalMemberSpending = 0;

  for (const member of uniqueMembers.values()) {
    const stats = statsByMember.get(Number(member.id));
    const totalTransactions = stats?.totalTransactions ?? 0;
    const totalSpending = stats?.totalSpending ?? 0;
    const averageTransaction =
      totalTransactions > 0 ? Math.round(totalSpending / totalTransactions) : 0;

    if (member.status === 'aktif') activeMembers += 1;
    else inactiveMembers += 1;

    if (totalTransactions > 0) membersWithTransactions += 1;
    totalMemberTransactions += totalTransactions;
    totalMemberSpending += totalSpending;

    items.push({
      id: Number(member.id),
      name: member.name,
      phone: member.phone,
      email: member.email,
      address: member.address,
      status: member.status,
      created_at: member.created_at,
      updated_at: member.updated_at,
      totalTransactions,
      totalSpending,
      averageTransaction,
      totalItemsBought: stats?.totalItemsBought ?? 0,
      lastTransactionAt: stats?.lastTransactionAt ?? null,
    });
  }

  return {
    range,
    totalMembers: items.length,
    activeMembers,
    inactiveMembers,
    membersWithTransactions,
    totalMemberTransactions,
    totalMemberSpending,
    items,
  };
}

export async function fetchMemberReport(
  params: MemberReportParams,
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<MemberReportSummary> {
  const cleanSearch = sanitizePostgrestOrTerm(params.search ?? '');
  const status = params.status ?? 'all';
  const { range } = params;

  const [memberRows, orderRows] = await Promise.all([
    (async () => {
      const collected: RawMemberReportRow[] = [];
      for (let batch = 0; batch < MAX_REPORT_BATCHES; batch += 1) {
        const from = batch * REPORT_BATCH_SIZE;
        const to = from + REPORT_BATCH_SIZE - 1;

        let query = client
          .from('members')
          .select('id, name, phone, email, address, status, created_at, updated_at')
          .order('name', { ascending: true })
          .order('id', { ascending: true });

        if (cleanSearch.length > 0) {
          query = query.or(
            `name.ilike.%${cleanSearch}%,phone.ilike.%${cleanSearch}%,email.ilike.%${cleanSearch}%`,
          );
        }

        if (status !== 'all') {
          query = query.eq('status', status);
        }

        const { data, error } = await query.range(from, to);
        if (error) {
          throw normalizeSupabaseError(error, 'Data member untuk laporan gagal dimuat.');
        }

        const rows = (data ?? []) as RawMemberReportRow[];
        collected.push(...rows);

        if (rows.length < REPORT_BATCH_SIZE) {
          break;
        }
      }
      return collected;
    })(),
    (async () => {
      const collected: RawMemberOrderSnapshotRow[] = [];
      for (let batch = 0; batch < MAX_REPORT_BATCHES; batch += 1) {
        const from = batch * REPORT_BATCH_SIZE;
        const to = from + REPORT_BATCH_SIZE - 1;

        const { data, error } = await client
          .from('orders')
          .select('id, member_id, total, created_at, order_items(id, quantity, subtotal)')
          .not('member_id', 'is', null)
          .gte('created_at', range.startUtcIso)
          .lt('created_at', range.endExclusiveUtcIso)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to);

        if (error) {
          throw normalizeSupabaseError(error, 'Data transaksi member gagal dimuat.');
        }

        const rows = (data ?? []) as unknown as RawMemberOrderSnapshotRow[];
        collected.push(...rows);

        if (rows.length < REPORT_BATCH_SIZE) {
          break;
        }
      }
      return collected;
    })(),
  ]);

  return aggregateMemberReport(memberRows, orderRows, range);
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
      transactionCount: day.transactionCount,
    })),
    recentOrders,
    topProducts,
    outOfStockProducts,
  };
}
