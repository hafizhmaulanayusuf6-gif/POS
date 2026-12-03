import type { DashboardData } from '@/types/domain';

/**
 * Clearly labeled Phase 1 preview data for visual and responsive validation.
 * Real Supabase RPC integration replaces this module in Phase 2 and Phase 3.
 */
export const PREVIEW_DASHBOARD_DATA: DashboardData = {
  todaySales: 685_000,
  todayTransactions: 5,
  totalProducts: 48,
  totalMembers: 16,
  outOfStockCount: 3,
  dailySales: [
    { date: '2026-11-27', dayLabel: 'Jum', shortDate: '27/11', fullDate: '27/11/2026', total: 840_000 },
    { date: '2026-11-28', dayLabel: 'Sab', shortDate: '28/11', fullDate: '28/11/2026', total: 1_260_000 },
    { date: '2026-11-29', dayLabel: 'Min', shortDate: '29/11', fullDate: '29/11/2026', total: 0 },
    { date: '2026-11-30', dayLabel: 'Sen', shortDate: '30/11', fullDate: '30/11/2026', total: 915_000 },
    { date: '2026-12-01', dayLabel: 'Sel', shortDate: '01/12', fullDate: '01/12/2026', total: 780_000 },
    { date: '2026-12-02', dayLabel: 'Rab', shortDate: '02/12', fullDate: '02/12/2026', total: 1_045_000 },
    { date: '2026-12-03', dayLabel: 'Kam', shortDate: '03/12', fullDate: '03/12/2026', total: 685_000 },
  ],
  recentOrders: [
    {
      id: 105,
      invoiceNumber: 'INV-20261203-00105',
      createdAt: '2026-12-03T15:18:00+07:00',
      customerName: 'Pelanggan Contoh 01',
      cashierName: 'Kasir Pratinjau',
      total: 185_000,
      paidAmount: 200_000,
      items: [
        {
          id: '105-1',
          productName: 'Beras Pandan Wangi 5 kg',
          price: 78_000,
          quantity: 2,
          subtotal: 156_000,
        },
        {
          id: '105-2',
          productName: 'Gula Pasir Kristal 1 kg',
          price: 14_500,
          quantity: 2,
          subtotal: 29_000,
        },
      ],
    },
    {
      id: 104,
      invoiceNumber: 'INV-20261203-00104',
      createdAt: '2026-12-03T14:42:00+07:00',
      customerName: null,
      cashierName: 'Kasir Pratinjau',
      total: 92_000,
      paidAmount: 100_000,
      items: [
        {
          id: '104-1',
          productName: 'Minyak Goreng Kemasan 2 L',
          price: 36_000,
          quantity: 2,
          subtotal: 72_000,
        },
        {
          id: '104-2',
          productName: 'Teh Celup Melati 25 pcs',
          price: 10_000,
          quantity: 2,
          subtotal: 20_000,
        },
      ],
    },
    {
      id: 103,
      invoiceNumber: 'INV-20261203-00103',
      createdAt: '2026-12-03T13:05:00+07:00',
      customerName: 'Pelanggan Contoh 02',
      cashierName: 'Admin Pratinjau',
      total: 164_000,
      paidAmount: 200_000,
      items: [
        {
          id: '103-1',
          productName: 'Kopi Bubuk Robusta 250 g',
          price: 28_000,
          quantity: 3,
          subtotal: 84_000,
        },
        {
          id: '103-2',
          productName: 'Susu UHT Full Cream 1 L',
          price: 20_000,
          quantity: 4,
          subtotal: 80_000,
        },
      ],
    },
    {
      id: 102,
      invoiceNumber: 'INV-20261203-00102',
      createdAt: '2026-12-03T11:27:00+07:00',
      customerName: null,
      cashierName: 'Kasir Pratinjau',
      total: 129_000,
      paidAmount: 150_000,
      items: [
        {
          id: '102-1',
          productName: 'Telur Ayam Negeri 1 kg',
          price: 29_000,
          quantity: 3,
          subtotal: 87_000,
        },
        {
          id: '102-2',
          productName: 'Tepung Terigu Serbaguna 1 kg',
          price: 14_000,
          quantity: 3,
          subtotal: 42_000,
        },
      ],
    },
    {
      id: 101,
      invoiceNumber: 'INV-20261203-00101',
      createdAt: '2026-12-03T09:50:00+07:00',
      customerName: 'Pelanggan Contoh 03',
      cashierName: 'Admin Pratinjau',
      total: 115_000,
      paidAmount: 120_000,
      items: [
        {
          id: '101-1',
          productName: 'Kecap Manis Botol 520 ml',
          price: 23_000,
          quantity: 5,
          subtotal: 115_000,
        },
      ],
    },
  ],
  topProducts: [
    { productId: 1, productName: 'Beras Pandan Wangi 5 kg', categoryName: 'Sembako', totalQuantity: 34 },
    { productId: 2, productName: 'Minyak Goreng Kemasan 2 L', categoryName: 'Sembako', totalQuantity: 29 },
    { productId: 3, productName: 'Susu UHT Full Cream 1 L', categoryName: 'Minuman', totalQuantity: 24 },
    { productId: 4, productName: 'Gula Pasir Kristal 1 kg', categoryName: 'Sembako', totalQuantity: 19 },
    { productId: 5, productName: 'Kopi Bubuk Robusta 250 g', categoryName: 'Minuman', totalQuantity: 15 },
  ],
  outOfStockProducts: [
    { id: 12, name: 'Air Mineral Galon 19 L', categoryName: 'Minuman', price: 21_000, stock: 0 },
    { id: 27, name: 'Sabun Cuci Piring 780 ml', categoryName: 'Kebutuhan Rumah', price: 16_500, stock: 0 },
    { id: 39, name: 'Mentega Kemasan 200 g', categoryName: 'Bahan Kue', price: 12_000, stock: 0 },
  ],
};

export const EMPTY_DASHBOARD_DATA: DashboardData = {
  todaySales: 0,
  todayTransactions: 0,
  totalProducts: 0,
  totalMembers: 0,
  outOfStockCount: 0,
  dailySales: PREVIEW_DASHBOARD_DATA.dailySales.map((day) => ({ ...day, total: 0 })),
  recentOrders: [],
  topProducts: [],
  outOfStockProducts: [],
};
