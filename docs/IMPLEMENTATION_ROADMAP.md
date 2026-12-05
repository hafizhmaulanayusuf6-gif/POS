# ZieMarket: Implementation Roadmap

## Phase 0 : Source Inspection & Architectural Blueprint (Selesai)
- [x] Inspeksi snapshot read-only Laravel 12 (`project_app-laravel_fileconcat.md`) mencakup migration, model, controller, middleware, route, export, dan Blade views.
- [x] Dokumentasi aturan bisnis, temuan bug lama, dan keputusan arsitektur (`PROJECT_BLUEPRINT.md`, `DATABASE_SCHEMA.md`, `SECURITY_AND_RLS.md`, `UI_UX_GUIDELINES.md`, `DESIGN.md`).

## Phase 1 : Project Foundation & Responsive Shell (Selesai)
- [x] Inisialisasi React 19 + TypeScript + Vite 6 + Tailwind CSS v4 + shadcn/ui + Radix UI + React Router 7 + TanStack Query 5 + Zustand 5 + React Hook Form + Zod + Recharts + Supabase JS.
- [x] Application shell responsif (desktop collapsible sidebar, topbar breadcrumb & menu akun, tablet/mobile Sheet drawer, mobile bottom navigation).
- [x] Konfigurasi SPA fallback (`vercel.json`, `public/_redirects`) dan `.env.example`.

## Phase 2 : Supabase Database, RLS, Storage, RPC & Edge Function (Selesai & Applied ke Cloud)
- [x] 10 migration SQL terurut diterapkan ke Supabase Cloud `ziemarket-dev` (`pjqqnjducyfqftimlxxd`):
  - Tabel: `profiles`, `categories`, `products`, `members`, `orders`, `order_items`, `inventory_movements`.
  - Trigger auto-provisioning profil (`kasir` default, mengabaikan `metadata.role`), sinkronisasi email, serta proteksi self-promotion & last-admin concurrent-safe (`pg_advisory_xact_lock`).
  - Least-privilege grants + RLS policies pada seluruh 7 tabel.
  - Bucket Storage `product-images` (public read, admin-only write, 2 MB, JPEG/PNG/WEBP).
  - RPC `public.create_sale()` (atomik, row locking `ORDER BY id ASC FOR UPDATE`, cashier-scoped idempotency + SHA-256 fingerprint, invoice `INV-YYYYMMDD-00001` WIB) dan `public.adjust_product_stock()`.
- [x] Edge Function `manage-users` deployed (`ACTIVE`, `verify_jwt = true`) dan lulus 8 skenario uji live Cloud.
- [x] Akun Admin pertama dibuat via `supabase/bootstrap/promote_first_admin.sql` dan proteksi Admin terakhir terverifikasi via `verify_last_admin_protection.sql`.
- [x] Suite pengujian database & integrasi Cloud diperbarui (`profiles.test.sql`, `rls.test.sql`, `inventory_and_storage.test.sql`, `verify-storage.mjs`, `checkout_concurrency.mjs`, `cleanup_concurrency_test.sql`, `docs/CLOUD_DATABASE_TESTING.md`).

## Phase 3 : Authentication & Access Control (Selesai)
- [x] Halaman `/login` berbasis React Hook Form + Zod (tanpa registrasi publik).
- [x] `AuthProvider`, `useAuth`, persistent session, pemulihan refresh, listener `onAuthStateChange` tanpa race condition, deteksi session expired, dan logout bersih.
- [x] Proteksi route (`RequireAuth`, `PublicOnlyRoute`, `RequireRole`) dan navigasi berbasis peran (`admin` -> `/`, `kasir` -> `/cashier`).

## Phase 4 : Product & Category Management (Selesai)
- [x] Halaman `/categories` (CRUD, pencarian, jumlah produk per kategori, pagination, proteksi duplikat `23505` dan FK `23503`).
- [x] Halaman `/products` (CRUD sesuai schema aktual, pencarian, filter kategori & stok, detail produk, pagination, proteksi FK `23503`).
- [x] Integrasi Supabase Storage `product-images` (validasi MIME & 2 MB, preview, anti file yatim, hapus gambar lama tak terpakai pasca commit DB).
- [x] Seluruh mutasi stok melalui RPC `public.adjust_product_stock()` (stok awal opsional & dialog **Sesuaikan Stok**).

## Phase 5 : Member Management (Selesai)
- [x] Halaman `/members` (CRUD, pencarian nama/telepon/email, filter status aktif/nonaktif, sorting, pagination, proteksi duplikat email `23505` & FK transaksi `23503`).
- [x] Detail member dengan ringkasan transaksi (jumlah, total nominal belanja, transaksi terakhir WIB) dan riwayat transaksi terpaginasi dari `public.orders`.

## Phase 6 : POS & Checkout Transactions (Selesai)
- [x] Halaman `/cashier` responsif (katalog + keranjang sticky desktop / sheet mobile), pemblokiran produk stok habis, pencarian & pilihan member aktif (`Pembeli umum` opsional).
- [x] Checkout tunai atomik eksklusif melalui RPC `public.create_sale()` dengan guard anti double-submit, `idempotency_key` kanonik, retry aman untuk error jaringan ambigu, dan pemetaan error lengkap.
- [x] Struk resmi dari hasil database dengan cetak thermal 80mm bersih (`@media print`).

## Phase 7 : Transaction History & Complete Reports (Selesai)
- [x] Halaman `/transactions` immutable dengan filter invoice, rentang tanggal WIB, kasir, pelanggan, detail snapshot `order_items`, dan cetak ulang struk.
- [x] Halaman `/reports` (`/reports/transactions`) dengan preset periode WIB (`Hari ini`, `7 hari terakhir`, `Bulan ini`, `Rentang kustom`), agregasi batch terpaginasi + deduplikasi ID, grafik harian Recharts (Omzet & Transaksi), produk terlaris snapshot, serta ekspor **Excel `.xlsx`** (ExcelJS) dan **CSV** terlindung dari formula injection.
- [x] Halaman `/reports/products` (Laporan Produk & Persediaan) dengan pencarian, filter kategori & status stok, sorting, estimasi nilai persediaan berbasis harga jual (`SUM(price * stock)`), pagination, dan ekspor **Excel `.xlsx`** multi-sheet sesuai filter aktif.
- [x] Halaman `/reports/members` (Laporan Member) dengan preset periode WIB, pencarian nama/telepon/email, filter status aktif/nonaktif, sorting, agregasi snapshot `orders`/`order_items`, dialog riwayat transaksi member, dan ekspor **Excel `.xlsx`** multi-sheet sesuai filter aktif.

## Phase 8 : User Management (Selesai)
- [x] Halaman `/users` khusus Admin membaca `public.profiles` dan menjalankan create, update (nama/email/role), dan delete melalui Edge Function `manage-users`.
- [x] Konfirmasi eksplisit perubahan peran, proteksi UI untuk akun sendiri, serta pemetaan HTTP `400`, `401`, `403`, `409`, dan `500`.

## Phase 9 : Final Dashboard, Settings & Operational Refinement (Selesai)
- [x] Integrasi live Dashboard Admin (`/`) dengan data aktual Supabase (omzet hari ini WIB, transaksi hari ini, rata-rata belanja, total produk/member/stok habis, grafik 7 hari Omzet & Transaksi, 5 transaksi terbaru lengkap nama kasir + cetak ulang struk, dan 5 produk terlaris).
- [x] Halaman `/settings` khusus Admin (profil pengguna aktif via `UPDATE (name)`, preferensi cetak struk lokal perangkat, dan tampilan jujur konfigurasi aplikasi tanpa ekspos kredensial).
- [x] Global `ErrorBoundary`, pembersihan state preview usang, optimasi bundle dengan `React.lazy` + `Suspense` + pemecahan chunk vendor Vite.
- [x] Dokumentasi operasional akhir (`README.md`, `docs/FINAL_QA_CHECKLIST.md`).

## Backlog Pengembangan Lanjutan (Belum Diimplementasikan)
- [ ] Tabel database `store_settings` untuk pengaturan global toko lintas perangkat (alamat/header struk kustom, threshold stok rendah kustom).
- [ ] Uji E2E otomatis Playwright dan regenerasi `src/types/database.types.ts` via Supabase CLI bila diperlukan.
