# ZieMarket: Final Acceptance Testing & Operational QA Checklist

Dokumen ini memisahkan secara tegas status verifikasi berdasarkan jenis bukti:
- **Unit Test (Vitest + Mock Supabase)**
- **Code Inspection & Static Security Audit**
- **Browser Test (Responsive & UI Interaktif)**
- **Cloud Test (Live Supabase Cloud `ziemarket-dev`)**

Legenda status:
- `PASS`: sudah diverifikasi dengan bukti nyata.
- `FAIL`: ditemukan kegagalan yang belum diperbaiki.
- `NOT TESTED`: belum diuji pada lapisan tersebut.
- `BLOCKED`: tidak dapat diuji karena prasyarat belum terpenuhi.

---

## Ringkasan Matriks Verifikasi Akhir

| # | Area / Modul | Unit Test (Vitest) | Code & Security Inspection | Browser Test (Responsive / UI) | Live Cloud Test (`ziemarket-dev`) | Catatan Bukti |
|---|---|---|---|---|---|---|
| 1 | Authentication (Login, Session, Logout, Expired) | `PASS` | `PASS` | `NOT TESTED` (fase final) | `NOT TESTED` (UI browser) | 10 test di `auth.test.tsx` lulus; login live via browser belum dijalankan |
| 2 | Role Access Control (Admin vs Kasir) | `PASS` | `PASS` | `NOT TESTED` | `NOT TESTED` (SQL `rls.test.sql` siap) | Seluruh route Admin ditolak untuk Kasir di unit test & RLS SQL siap |
| 3 | Dashboard Admin (`/`) | `PASS` | `PASS` | `NOT TESTED` (setelah live data) | `NOT TESTED` | 4 test di `App.test.tsx` lulus (termasuk error tanpa nol palsu); UI shell dasar pernah dicek di Fase 1 |
| 4 | Manajemen Kategori (`/categories`) | `PASS` | `PASS` | `NOT TESTED` | `NOT TESTED` | 6 test di `categories.test.tsx` lulus (validasi, `23505`, `23503`, RBAC) |
| 5 | Manajemen Produk (`/products`) & Storage | `PASS` | `PASS` | `NOT TESTED` | `NOT TESTED` (`verify-storage.mjs` siap) | 8 test di `products.test.tsx` lulus; tidak ada direct update `products.stock` |
| 6 | Penyesuaian Stok RPC (`adjust_product_stock`) | `PASS` | `PASS` | `NOT TESTED` | `NOT TESTED` (`inventory_and_storage.test.sql` siap) | Unit test & inspeksi kode memastikan semua perubahan stok lewat RPC |
| 7 | Manajemen Member (`/members`) & Riwayat Order | `PASS` | `PASS` | `NOT TESTED` | `NOT TESTED` | 9 test di `members.test.tsx` lulus (validasi, `23505`, `23503`, order summary/history) |
| 8 | POS & Checkout (`create_sale` + Idempotency) | `PASS` | `PASS` | `NOT TESTED` | `NOT TESTED` (`checkout_concurrency.mjs` siap) | 9 test di `cashier.test.tsx` lulus; 0 direct insert ke `orders`/`order_items`/`inventory_movements` |
| 9 | Struk & Cetak Thermal (`@media print`) | `PASS` | `PASS` | `NOT TESTED` | `NOT TESTED` | Rendering & `window.print()` teruji di Vitest; hasil cetak fisik/PDF perlu uji browser |
| 10 | Riwayat Transaksi (`/transactions`) | `PASS` | `PASS` | `NOT TESTED` | `NOT TESTED` | Snapshot `order_items`, filter WIB/invoice/kasir/member teruji di `reportsAndTransactions.test.tsx` |
| 11 | Laporan Penjualan (`/reports`), Produk (`/reports/products`), Member (`/reports/members`) & Ekspor `.xlsx` / CSV | `PASS` | `PASS` | `NOT TESTED` | `NOT TESTED` | Batas WIB, deduplikasi ID, estimasi persediaan harga jual, snapshot member, formula-injection CSV & round-trip workbook `.xlsx` ExcelJS teruji di Vitest |
| 12 | Manajemen Pengguna (`/users` + `manage-users`) | `PASS` | `PASS` | `NOT TESTED` | `PASS` (Edge Function 8 skenario + proteksi Admin terakhir) | 7 test UI/HTTP 400/401/403/409/500 di `users.test.tsx` lulus; Edge Function Cloud sudah teruji 8 skenario, UI `/users` live belum dicek di browser |
| 13 | Pengaturan Aplikasi (`/settings`) & ErrorBoundary | `PASS` | `PASS` | `NOT TESTED` | `NOT TESTED` | 4 test di `settings.test.tsx` lulus (`UPDATE (name)` saja, preferensi cetak lokal, ErrorBoundary) |
| 14 | Security & Secret Hygiene Audit | `PASS` | `PASS` | N/A | `PASS` (10 migration + RLS diterapkan) | 0 service-role/secret key di `src/`, `.env.local` diabaikan Git, 0 `auth.signUp`, 0 mutasi transaksi langsung |
| 15 | Automated Build, Lint & Bundle Size | `PASS` | `PASS` | N/A | N/A | `eslint .` = 0 error, `vitest run` = 11/11 file (86/86 test), `tsc -b && vite build` = 0 warning chunk |

---

## Daftar Pemeriksaan Manual yang Wajib Dijalankan Sebelum Operasional

Jalankan `npm.cmd run dev` secara lokal di `D:\POS` lalu verifikasi setiap poin berikut terhadap Supabase Cloud `ziemarket-dev` secara terkontrol (jangan mengubah atau menghapus akun Admin utama; bersihkan data uji setelah selesai).

### A. Pengujian Database & Storage Cloud (Jika Belum Dijalankan)
Lihat langkah detail pada [CLOUD_DATABASE_TESTING.md](./CLOUD_DATABASE_TESTING.md):
- [ ] `NOT TESTED` Jalankan di Supabase SQL Editor (`BEGIN ... ROLLBACK`): `schema.test.sql`, `profiles.test.sql`, `rls.test.sql`, `checkout.test.sql`, `inventory_and_storage.test.sql`.
- [ ] `NOT TESTED` Jalankan di PowerShell 7: `node .\scripts\integration\verify-storage.mjs --confirm-cloud-test`.
- [ ] `NOT TESTED` Jalankan di PowerShell 7: `node .\supabase\tests\database\checkout_concurrency.mjs --confirm-cloud-test`, lalu bersihkan 1 order uji melalui `supabase/tests/manual/cleanup_concurrency_test.sql`.

### B. Pengujian Browser End-to-End (Admin & Kasir)
1. **Login, Session & Logout**
   - [ ] `NOT TESTED` Buka `/` tanpa login -> diarahkan ke `/login`; uji form kosong dan password salah.
   - [ ] `NOT TESTED` Login sebagai Admin -> masuk `/` (Dashboard live); refresh halaman -> sesi pulih tanpa terpental ke `/login`.
   - [ ] `NOT TESTED` Tambah item ke keranjang `/cashier`, lalu klik **Keluar** -> sesi berakhir, keranjang kosong, dan login akun lain tidak mewarisi keranjang sebelumnya.
2. **Proteksi Role Kasir**
   - [ ] `NOT TESTED` Login sebagai akun Kasir sementara -> diarahkan ke `/cashier`; ketik langsung `/products`, `/categories`, `/members`, `/transactions`, `/reports`, `/users`, `/settings` -> seluruhnya tampil **Akses Ditolak**.
3. **Kategori & Produk + Storage + Stok RPC**
   - [ ] `NOT TESTED` Di `/categories`: buat kategori uji, uji duplikat nama (`23505`), edit nama, uji tolak hapus saat dipakai produk (`23503`).
   - [ ] `NOT TESTED` Di `/products`: buat produk dengan gambar JPG/PNG/WEBP (`<= 2 MB`) dan stok awal `5`, uji validasi file > 2 MB / MIME salah, cek **Detail**, uji **Stok** (`restock` & `adjustment`), ganti/hapus gambar di **Edit**, dan verifikasi file lama terhapus di Storage.
4. **Member**
   - [ ] `NOT TESTED` Di `/members`: buat member `aktif`, uji email duplikat (`23505`), cari berdasarkan nama/telepon/email, buka **Detail** untuk melihat ringkasan & riwayat transaksi, ubah status ke `nonaktif` dan pastikan hilang dari pilihan `/cashier`.
5. **POS, Checkout, Idempotency & Cetak Struk**
   - [ ] `NOT TESTED` Di `/cashier`: pastikan produk stok `0` tidak bisa ditambah, uji stepper `+`/`-`, pilih member aktif & hapus ke `Pembeli umum`, lakukan 1 checkout tunai valid -> pastikan invoice `INV-YYYYMMDD-...` muncul dan stok berkurang.
   - [ ] `NOT TESTED` Uji Print Preview (`Cetak Struk`) -> hanya tampak struk 80mm bersih tanpa sidebar/topbar/tombol.
   - [ ] `NOT TESTED` Simulasikan `Offline` di DevTools saat klik bayar -> muncul status belum terkonfirmasi dengan kunci idempotensi yang sama; aktifkan jaringan kembali -> klik **Coba Lagi dengan Kunci Sama** -> pastikan tidak terjadi transaksi ganda.
6. **Riwayat Transaksi, Laporan Lengkap & Ekspor Excel (`.xlsx`) / CSV**
   - [ ] `NOT TESTED` Di `/transactions`: cari nomor invoice, uji filter tanggal WIB, kasir, dan pelanggan; ubah harga produk di `/products` lalu cek **Detail** transaksi lama -> harga snapshot tetap utuh; uji **Cetak Ulang Struk**.
   - [ ] `NOT TESTED` Di `/reports`: uji preset **Hari ini**, **7 hari terakhir**, **Bulan ini**, **Rentang kustom**, ganti metrik grafik (`Omzet` / `Transaksi`), klik **Export Excel** (`.xlsx`) & **Ekspor CSV** lalu buka di Microsoft Excel / LibreOffice Calc.
   - [ ] `NOT TESTED` Di `/reports/products`: uji pencarian, filter kategori, filter status stok (`Tersedia`/`Habis`), sorting, lalu klik **Export Excel** dan pastikan file `.xlsx` memuat seluruh data sesuai filter (tidak terpotong halaman 1).
   - [ ] `NOT TESTED` Di `/reports/members`: uji preset periode WIB, pencarian nama/telepon/email, filter status aktif/nonaktif, klik **Detail** untuk riwayat transaksi member, lalu klik **Export Excel** dan pastikan file `.xlsx` memuat seluruh data sesuai filter.
7. **Manajemen Pengguna & Pengaturan**
   - [ ] `NOT TESTED` Di `/users`: verifikasi baris Admin utama bertanda **Anda** dengan tombol **Hapus** nonaktif; buat 1 akun Kasir sementara, promosi ke Admin (verifikasi modal konfirmasi peran), turunkan ke Kasir, lalu hapus akun uji tersebut.
   - [ ] `NOT TESTED` Di `/settings`: ubah **Nama Tampilan** Admin, simpan, refresh halaman -> nama baru tersimpan di Topbar; uji toggle preferensi cetak struk perangkat pada dialog cetak ulang.
8. **Responsive Layout Visual (`1440px`, `1024px`, `768px`, `390px`, `360px`)**
   - [ ] `NOT TESTED` Periksa `/login`, `/`, `/cashier`, `/products`, `/categories`, `/members`, `/transactions`, `/reports`, `/users`, dan `/settings` pada ke-5 lebar viewport untuk memastikan 0 horizontal overflow, kontrol sentuh nyaman, dan modal/sheet/grafik terbaca jelas.
