export type UserRole = 'admin' | 'kasir';

export type UiPreviewState = 'preview' | 'loading' | 'empty' | 'error';

export interface DailySalesPoint {
  date: string;
  dayLabel: string;
  shortDate: string;
  fullDate: string;
  total: number;
  transactionCount?: number;
}

export interface OrderLineItem {
  id: string;
  productName: string;
  price: number;
  quantity: number;
  subtotal: number;
}

export interface RecentOrder {
  id: number;
  invoiceNumber: string;
  createdAt: string;
  customerName: string | null;
  cashierName: string;
  total: number;
  paidAmount: number;
  items: OrderLineItem[];
}

export interface TopProductStat {
  productId: number;
  productName: string;
  categoryName: string;
  totalQuantity: number;
}

export interface OutOfStockProduct {
  id: number;
  name: string;
  categoryName: string;
  price: number;
  stock: 0;
}

export interface DashboardData {
  todaySales: number;
  todayTransactions: number;
  totalProducts: number;
  totalMembers: number;
  outOfStockCount: number;
  dailySales: DailySalesPoint[];
  recentOrders: RecentOrder[];
  topProducts: TopProductStat[];
  outOfStockProducts: OutOfStockProduct[];
}

export type ToastVariant = 'info' | 'success' | 'warning' | 'danger';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
}
