import {
  BarChart3,
  Boxes,
  History,
  LayoutDashboard,
  Package,
  Settings,
  ShoppingCart,
  Tag,
  UserCog,
  Users,
  FileSpreadsheet,
  type LucideIcon,
} from 'lucide-react';
import type { UserRole } from '@/types/domain';

export interface NavItem {
  id: string;
  label: string;
  shortLabel: string;
  path: string;
  group: 'Ringkasan' | 'Transaksi' | 'Master Data' | 'Laporan' | 'Sistem';
  icon: LucideIcon;
  roles: UserRole[];
  status: 'ready' | 'phase3';
  description: string;
  supabaseTargets: string[];
  preservedRules: string[];
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    shortLabel: 'Dashboard',
    path: '/',
    group: 'Ringkasan',
    icon: LayoutDashboard,
    roles: ['admin'],
    status: 'ready',
    description: 'Ringkasan omzet harian, grafik penjualan 7 hari, stok habis, transaksi terbaru, dan produk terlaris.',
    supabaseTargets: ['orders', 'order_items', 'products', 'members', 'RPC get_dashboard_summary'],
    preservedRules: [
      'Omzet hari ini dihitung dari SUM(orders.total), bukan paid_amount.',
      'Rentang tanggal menggunakan zona waktu Asia/Jakarta (WIB).',
    ],
  },
  {
    id: 'cashier',
    label: 'Kasir / POS',
    shortLabel: 'Kasir',
    path: '/cashier',
    group: 'Transaksi',
    icon: ShoppingCart,
    roles: ['admin', 'kasir'],
    status: 'ready',
    description: 'Antarmuka kasir cepat dengan katalog produk, keranjang, pemilihan member aktif, dan checkout atomik.',
    supabaseTargets: ['products (SELECT)', 'members (SELECT aktif)', 'RPC create_sale()'],
    preservedRules: [
      'Harga dan total selalu dihitung ulang di PostgreSQL dari baris produk yang dikunci (FOR UPDATE).',
      'Duplikasi item keranjang digabung sebelum validasi stok dan pengurangan stok.',
      'Dilindungi idempotency_key untuk mencegah transaksi ganda.',
    ],
  },
  {
    id: 'transactions',
    label: 'Riwayat Transaksi',
    shortLabel: 'Riwayat',
    path: '/transactions',
    group: 'Transaksi',
    icon: History,
    roles: ['admin'],
    status: 'ready',
    description: 'Daftar seluruh transaksi lengkap dengan pencarian invoice, pelanggan, nama produk, dan cetak struk.',
    supabaseTargets: ['orders', 'order_items', 'members', 'profiles'],
    preservedRules: [
      'Detail item memakai snapshot product_name dan price saat transaksi terjadi.',
      'Pencarian "pembeli umum" mencocokkan transaksi tanpa member (member_id IS NULL).',
    ],
  },
  {
    id: 'products',
    label: 'Produk',
    shortLabel: 'Produk',
    path: '/products',
    group: 'Master Data',
    icon: Package,
    roles: ['admin'],
    status: 'ready',
    description: 'Pengelolaan katalog produk, harga jual integer IDR, stok, kategori, dan gambar via Supabase Storage.',
    supabaseTargets: ['products', 'categories', 'inventory_movements', 'Storage: product-images'],
    preservedRules: [
      'Produk yang pernah terjual tidak dapat dihapus (ON DELETE RESTRICT).',
      'Gambar gagal unggah dibersihkan otomatis agar tidak menjadi file yatim.',
    ],
  },
  {
    id: 'categories',
    label: 'Kategori',
    shortLabel: 'Kategori',
    path: '/categories',
    group: 'Master Data',
    icon: Tag,
    roles: ['admin'],
    status: 'ready',
    description: 'Pengelolaan kategori produk dengan nama unik dan perlindungan hapus saat masih digunakan.',
    supabaseTargets: ['categories', 'products'],
    preservedRules: [
      'Nama kategori unik (case-insensitive).',
      'Kategori yang masih dipakai produk tidak dapat dihapus.',
    ],
  },
  {
    id: 'members',
    label: 'Member',
    shortLabel: 'Member',
    path: '/members',
    group: 'Master Data',
    icon: Users,
    roles: ['admin'],
    status: 'ready',
    description: 'Data pelanggan terdaftar dengan status aktif/nonaktif dan riwayat keterkaitan transaksi.',
    supabaseTargets: ['members', 'orders'],
    preservedRules: [
      'Hanya member berstatus aktif yang tampil di pilihan pelanggan Kasir.',
      'Member yang sudah memiliki transaksi tidak dapat dihapus.',
    ],
  },
  {
    id: 'users',
    label: 'Pengguna',
    shortLabel: 'Pengguna',
    path: '/users',
    group: 'Master Data',
    icon: UserCog,
    roles: ['admin'],
    status: 'ready',
    description: 'Manajemen akun Admin dan Kasir secara aman melalui Supabase Auth Edge Function.',
    supabaseTargets: ['profiles', 'Edge Function: manage-users'],
    preservedRules: [
      'Registrasi publik dinonaktifkan; hanya admin yang membuat akun.',
      'Admin terakhir tidak dapat dihapus atau diturunkan rolenya, dan pengguna tidak dapat mengubah rolenya sendiri.',
    ],
  },
  {
    id: 'report-transactions',
    label: 'Laporan Penjualan',
    shortLabel: 'Lap. Penjualan',
    path: '/reports',
    group: 'Laporan',
    icon: BarChart3,
    roles: ['admin'],
    status: 'ready',
    description: 'Rekap transaksi berdasarkan rentang tanggal dan pencarian dengan ekspor Excel (.xlsx) dan CSV.',
    supabaseTargets: ['orders', 'order_items', 'ExcelJS'],
    preservedRules: [
      'Ringkasan menghitung jumlah transaksi, total omzet, rata-rata transaksi, dan total unit terjual sesuai filter.',
      'Ekspor Excel dan CSV dilindungi dari formula injection.',
    ],
  },
  {
    id: 'report-products',
    label: 'Laporan Produk',
    shortLabel: 'Lap. Produk',
    path: '/reports/products',
    group: 'Laporan',
    icon: Boxes,
    roles: ['admin'],
    status: 'ready',
    description: 'Analisis stok produk per kategori dan ketersediaan lengkap dengan estimasi nilai persediaan dan ekspor Excel (.xlsx).',
    supabaseTargets: ['products', 'categories', 'ExcelJS'],
    preservedRules: [
      'Potensi nilai stok dihitung dari SUM(price * stock) berdasarkan harga jual saat ini.',
      'Mendukung filter kategori, status stok (semua, tersedia, habis), dan pencarian.',
    ],
  },
  {
    id: 'report-members',
    label: 'Laporan Member',
    shortLabel: 'Lap. Member',
    path: '/reports/members',
    group: 'Laporan',
    icon: FileSpreadsheet,
    roles: ['admin'],
    status: 'ready',
    description: 'Ringkasan aktivitas belanja tiap member berdasarkan snapshot transaksi historis dan ekspor Excel (.xlsx).',
    supabaseTargets: ['members', 'orders', 'ExcelJS'],
    preservedRules: [
      'Kartu ringkasan menampilkan kondisi keseluruhan member (total, aktif, nonaktif, pernah bertransaksi).',
      'Tabel memuat jumlah transaksi dan total belanja tiap member.',
    ],
  },
  {
    id: 'settings',
    label: 'Pengaturan',
    shortLabel: 'Pengaturan',
    path: '/settings',
    group: 'Sistem',
    icon: Settings,
    roles: ['admin'],
    status: 'ready',
    description: 'Profil pengguna aktif, preferensi cetak struk perangkat, dan informasi konfigurasi operasional.',
    supabaseTargets: ['profiles (UPDATE name)'],
    preservedRules: [
      'Perubahan profil mandiri hanya mengizinkan kolom name melalui GRANT dan RLS.',
      'Pengaturan sensitif dan kredensial backend tidak pernah ditampilkan pada UI.',
    ],
  },
];

export const NAV_GROUPS: Array<NavItem['group']> = [
  'Ringkasan',
  'Transaksi',
  'Master Data',
  'Laporan',
  'Sistem',
];

export function getNavItemsForRole(role: UserRole): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}

export function getNavItemByPath(pathname: string): NavItem | undefined {
  if (pathname === '/reports/transactions') {
    return NAV_ITEMS.find((item) => item.path === '/reports');
  }
  return NAV_ITEMS.find((item) => item.path === pathname);
}
