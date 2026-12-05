# ZieMarket

ZieMarket adalah aplikasi Point of Sale (POS) dan manajemen operasional toko modern yang dibangun ulang dari sistem Laravel 12 ke ekosistem React 19, TypeScript, Vite 6, Tailwind CSS v4, shadcn/ui, dan Supabase (PostgreSQL, Auth, Storage, Edge Functions).

## Status Pengembangan Saat Ini

### Selesai & Terintegrasi
- **Fase 0 & 1 (Fondasi & UI Shell):** Dokumentasi arsitektur, sistem desain WCAG AA (`Plus Jakarta Sans` + `IBM Plex Mono`, warm alabaster & deep emerald), layout responsif (desktop sidebar, tablet/mobile drawer, mobile bottom nav), dan Error Boundary global.
- **Fase 2 (Backend Supabase Cloud):** 10 migration SQL terurut, RLS pada seluruh 7 tabel, trigger provisioning profil & perlindungan Admin terakhir, bucket Storage `product-images` (2 MB, JPEG/PNG/WEBP), RPC atomik `create_sale()` (row locking + idempotency + invoice `Asia/Jakarta`), RPC `adjust_product_stock()`, serta Edge Function `manage-users` (deployed & ACTIVE).
- **Fase 3 (Autentikasi & Access Control):** Login email/password nyata, persistent session + refresh recovery, `AuthContext` + `onAuthStateChange` tanpa race condition, logout, penanganan session expired, proteksi route (`RequireAuth`, `PublicOnlyRoute`, `RequireRole`), dan navigasi berbasis peran (`admin` vs `kasir`).
- **Fase 4 (Produk & Kategori):** CRUD Kategori (`/categories`) dan Produk (`/products`), upload/ganti/hapus gambar via Supabase Storage API dengan cleanup file yatim, proteksi relasi `23503` & duplikat `23505`, serta penyesuaian stok eksklusif melalui RPC `adjust_product_stock()`.
- **Fase 5 (Member):** CRUD Member (`/members`), pencarian nama/telepon/email, filter status aktif/nonaktif, sorting, detail member dengan ringkasan & riwayat transaksi terpaginasi dari `orders`.
- **Fase 6 (POS & Checkout):** Halaman `/cashier` responsif (katalog + keranjang sticky desktop / sheet mobile), pencarian member aktif, pembayaran tunai atomik via RPC `create_sale()`, manajemen `idempotency_key` + retry aman untuk error jaringan ambigu, dan cetak struk thermal 80mm (`@media print`).
- **Fase 7 & Laporan Lengkap (Riwayat Transaksi, Laporan Penjualan, Produk & Member + Excel `.xlsx`):** Halaman `/transactions` immutable dengan filter invoice/tanggal WIB/kasir/pelanggan + detail snapshot + cetak ulang struk, halaman `/reports` (`/reports/transactions`) dengan preset periode WIB, grafik Recharts, produk terlaris snapshot, serta halaman **Laporan Produk** (`/reports/products`) dan **Laporan Member** (`/reports/members`), seluruhnya dilengkapi ekspor **Excel `.xlsx`** (ExcelJS multi-sheet terlindung dari formula injection) selain ekspor CSV penjualan.
- **Fase 8 (Manajemen Pengguna):** Halaman `/users` khusus Admin untuk melihat `public.profiles` dan menjalankan create/update/role-change/delete melalui Edge Function `manage-users` dengan konfirmasi perubahan peran, guard akun sendiri, dan pemetaan HTTP 400/401/403/409/500.
- **Fase 9 (Dashboard Live, Pengaturan & Optimasi):** Dashboard Admin live (`/`) terhubung ke Supabase, halaman `/settings` (update nama profil sendiri, preferensi cetak struk lokal, info konfigurasi operasional), Error Boundary global, dan route code-splitting (`React.lazy` + `Suspense`).

### Tertunda (Pengembangan Lanjutan)
- Tabel database khusus pengaturan global toko (misalnya alamat header struk kustom atau threshold stok rendah kustom antar perangkat).
- Uji E2E otomatis Playwright terhadap environment staging.

## Dokumentasi
- [DESIGN.md](./DESIGN.md)
- [docs/PROJECT_BLUEPRINT.md](./docs/PROJECT_BLUEPRINT.md)
- [docs/DATABASE_SCHEMA.md](./docs/DATABASE_SCHEMA.md)
- [docs/SECURITY_AND_RLS.md](./docs/SECURITY_AND_RLS.md)
- [docs/UI_UX_GUIDELINES.md](./docs/UI_UX_GUIDELINES.md)
- [docs/IMPLEMENTATION_ROADMAP.md](./docs/IMPLEMENTATION_ROADMAP.md)
- [docs/SUPABASE_SETUP.md](./docs/SUPABASE_SETUP.md)
- [docs/CLOUD_DATABASE_TESTING.md](./docs/CLOUD_DATABASE_TESTING.md)
- [docs/FINAL_QA_CHECKLIST.md](./docs/FINAL_QA_CHECKLIST.md)

## Menjalankan Secara Lokal (Windows PowerShell 7)

1. Pasang dependensi:
   ```powershell
   npm.cmd install
   ```
2. Salin `.env.example` menjadi `.env.local` dan lengkapi `VITE_SUPABASE_URL` serta `VITE_SUPABASE_ANON_KEY` (jangan pernah memasukkan `service_role` atau `sb_secret_` key ke frontend).
3. Jalankan server pengembangan:
   ```powershell
   npm.cmd run dev
   ```

## Perintah Penting
- `npm.cmd run dev` : Menjalankan server pengembangan Vite
- `npm.cmd run build` : Type-check TypeScript (`tsc -b`) dan build produksi Vite
- `npm.cmd run lint` : Pemeriksaan ESLint
- `npm.cmd test` : Menjalankan seluruh unit test Vitest

## Deployment
- SPA fallback tersedia untuk **Vercel** (`vercel.json`) dan **Cloudflare Pages** (`public/_redirects`).
- Catatan paket: Vercel Hobby hanya untuk proyek non-komersial (gunakan Vercel Pro atau Cloudflare Pages untuk operasional komersial). Supabase Free Tier dapat pause otomatis setelah 7 hari tanpa aktivitas; gunakan Supabase Pro untuk POS harian.
