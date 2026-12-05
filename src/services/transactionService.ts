import { jakartaDateBoundsToUtcIso } from '@/lib/dateRange';
import { normalizeSupabaseError } from '@/lib/errors';
import { getSupabaseClient, type TypedSupabaseClient } from '@/lib/supabase';
import type { CreateSaleResult } from '@/types/database.types';

export interface TransactionItemSnapshot {
  id: number;
  productId: number;
  productName: string;
  price: number;
  quantity: number;
  subtotal: number;
}

export interface TransactionRecord {
  id: number;
  invoiceNumber: string;
  createdAt: string;
  cashierId: string;
  cashierName: string;
  memberId: number | null;
  memberName: string | null;
  total: number;
  paidAmount: number;
  changeAmount: number;
  totalUnits: number;
  items: TransactionItemSnapshot[];
}

export interface TransactionListParams {
  invoiceSearch?: string;
  startDate?: string;
  endDate?: string;
  cashierId?: string | null;
  memberFilter?: 'all' | 'unassigned' | number;
  sortDirection?: 'desc' | 'asc';
  page?: number;
  pageSize?: number;
}

export interface PaginatedTransactions {
  items: TransactionRecord[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface FilterOption {
  id: string;
  label: string;
}

export interface RawOrderQueryRow {
  id: number;
  invoice_number: string;
  member_id: number | null;
  cashier_id: string;
  total: number;
  paid_amount: number;
  created_at: string;
  profiles?: { id: string; name: string } | Array<{ id: string; name: string }> | null;
  members?: { id: number; name: string } | Array<{ id: number; name: string }> | null;
  order_items?: Array<{
    id: number;
    product_id: number;
    product_name: string;
    price: number;
    quantity: number;
    subtotal: number;
  }> | null;
}

export const ORDER_WITH_RELATIONS_SELECT =
  'id, invoice_number, member_id, cashier_id, total, paid_amount, created_at, profiles(id, name), members(id, name), order_items(id, product_id, product_name, price, quantity, subtotal)';

function unwrapRelation<T>(rel: T | T[] | null | undefined): T | null {
  if (!rel) return null;
  return Array.isArray(rel) ? (rel[0] ?? null) : rel;
}

export function mapRawOrderToTransaction(row: RawOrderQueryRow): TransactionRecord {
  const cashier = unwrapRelation(row.profiles);
  const member = unwrapRelation(row.members);
  const items: TransactionItemSnapshot[] = (row.order_items ?? [])
    .slice()
    .sort((a, b) => a.id - b.id)
    .map((item) => ({
      id: item.id,
      productId: item.product_id,
      productName: item.product_name,
      price: Number(item.price),
      quantity: Number(item.quantity),
      subtotal: Number(item.subtotal),
    }));

  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0);
  const total = Number(row.total);
  const paidAmount = Number(row.paid_amount);

  return {
    id: Number(row.id),
    invoiceNumber: row.invoice_number,
    createdAt: row.created_at,
    cashierId: row.cashier_id,
    cashierName: cashier?.name ?? 'Kasir',
    memberId: row.member_id,
    memberName: member?.name ?? null,
    total,
    paidAmount,
    changeAmount: Math.max(0, paidAmount - total),
    totalUnits,
    items,
  };
}

export function toSaleReceiptResult(tx: TransactionRecord): CreateSaleResult {
  return {
    success: true,
    idempotent_replay: false,
    order_id: tx.id,
    invoice_number: tx.invoiceNumber,
    cashier_id: tx.cashierId,
    cashier_name: tx.cashierName,
    member: tx.memberId !== null && tx.memberName ? { id: tx.memberId, name: tx.memberName } : null,
    total: tx.total,
    paid_amount: tx.paidAmount,
    change_amount: tx.changeAmount,
    created_at: tx.createdAt,
    items: tx.items.map((item) => ({
      id: item.id,
      product_id: item.productId,
      product_name: item.productName,
      price: item.price,
      quantity: item.quantity,
      subtotal: item.subtotal,
    })),
  };
}

export async function listTransactions(
  params: TransactionListParams = {},
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<PaginatedTransactions> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.max(1, Math.min(100, params.pageSize ?? 10));
  const invoiceSearch = (params.invoiceSearch ?? '').trim();
  const sortAsc = params.sortDirection === 'asc';
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  let query = client
    .from('orders')
    .select(ORDER_WITH_RELATIONS_SELECT, { count: 'exact' })
    .order('created_at', { ascending: sortAsc })
    .order('id', { ascending: sortAsc });

  if (invoiceSearch.length > 0) {
    query = query.ilike('invoice_number', `%${invoiceSearch}%`);
  }

  if (params.startDate && /^\d{4}-\d{2}-\d{2}$/.test(params.startDate)) {
    const { startUtcIso } = jakartaDateBoundsToUtcIso(params.startDate, params.startDate);
    query = query.gte('created_at', startUtcIso);
  }

  if (params.endDate && /^\d{4}-\d{2}-\d{2}$/.test(params.endDate)) {
    const { endExclusiveUtcIso } = jakartaDateBoundsToUtcIso(params.endDate, params.endDate);
    query = query.lt('created_at', endExclusiveUtcIso);
  }

  if (params.cashierId) {
    query = query.eq('cashier_id', params.cashierId);
  }

  if (params.memberFilter === 'unassigned') {
    query = query.is('member_id', null);
  } else if (typeof params.memberFilter === 'number' && params.memberFilter > 0) {
    query = query.eq('member_id', params.memberFilter);
  }

  const { data, count, error } = await query.range(from, to);

  if (error) {
    throw normalizeSupabaseError(error, 'Riwayat transaksi gagal dimuat.');
  }

  const rows = (data ?? []) as unknown as RawOrderQueryRow[];
  const items = rows.map(mapRawOrderToTransaction);

  return {
    items,
    totalCount: count ?? items.length,
    page,
    pageSize,
  };
}

export async function listCashierFilterOptions(
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<FilterOption[]> {
  const { data, error } = await client
    .from('profiles')
    .select('id, name')
    .order('name', { ascending: true });

  if (error) {
    throw normalizeSupabaseError(error, 'Daftar kasir gagal dimuat.');
  }

  return (data ?? []).map((row) => ({ id: row.id, label: row.name }));
}

export async function listMemberFilterOptions(
  client: TypedSupabaseClient = getSupabaseClient(),
): Promise<FilterOption[]> {
  const { data, error } = await client
    .from('members')
    .select('id, name')
    .order('name', { ascending: true });

  if (error) {
    throw normalizeSupabaseError(error, 'Daftar member gagal dimuat.');
  }

  return (data ?? []).map((row) => ({ id: String(row.id), label: row.name }));
}
