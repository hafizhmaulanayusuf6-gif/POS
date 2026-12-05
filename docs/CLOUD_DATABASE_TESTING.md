# Panduan Pengujian Database & Storage di Supabase Cloud (ZieMarket)

Panduan ringkas untuk menjalankan pengujian runtime database, Storage, dan konkurensi checkout terhadap project Supabase Cloud **`ziemarket-dev`** (`pjqqnjducyfqftimlxxd`, region Singapore) tanpa Docker dan tanpa `psql`.

## Prasyarat

- 10 migration SQL sudah diterapkan di `ziemarket-dev`.
- Akun Administrator utama sudah dibuat dan diverifikasi.
- Edge Function `manage-users` sudah aktif (`ACTIVE`).
- File `.env.local` di root project (`D:\POS\.env.local`) berisi `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` (atau `VITE_SUPABASE_PUBLISHABLE_KEY`) yang mengarah ke `https://pjqqnjducyfqftimlxxd.supabase.co`.
- Terminal lokal menggunakan **Windows PowerShell 7** (`pwsh`) dan **Node.js 24+**.

## Jenis Pengujian

1. **Pengujian SQL Editor (`BEGIN ... ROLLBACK`)**
   Dijalankan langsung di **Supabase Dashboard -> SQL Editor** (`ziemarket-dev`). Seluruh skrip menggunakan fixture terisolasi (`gen_random_uuid()`) dan diakhiri `ROLLBACK;`, sehingga tidak meninggalkan perubahan permanen dan tidak pernah menyentuh akun Admin utama.
2. **Pengujian Node.js Live Cloud (HTTP API)**
   Dijalankan dari PowerShell 7 di `D:\POS`. Membutuhkan opt-in eksplisit (`--confirm-cloud-test` atau `ZIEMARKET_ALLOW_CLOUD_TEST=true`), mengunci target hanya ke `pjqqnjducyfqftimlxxd`, dan meminta input email + password Admin secara interaktif (password tersembunyi, tidak pernah dicetak atau disimpan ke disk).

---

## Urutan Eksekusi Pengujian

### 1. Schema & Constraints (SQL Editor)

- File: `supabase/tests/database/schema.test.sql`
- Cara: Salin isi file ke Supabase SQL Editor -> klik **Run**.
- Hasil yang diharapkan: `PASS: schema.test.sql (...)`.

### 2. Profiles & Self-Promotion Guard (SQL Editor)

- File: `supabase/tests/database/profiles.test.sql`
- Cara: Salin isi file ke Supabase SQL Editor -> klik **Run**.
- Cakupan: auto-provisioning role default `kasir`, pengabaian `metadata.role = 'admin'`, blokir self-promotion & ubah email oleh Kasir, serta promosi/demosi pada akun uji terisolasi.
- Catatan: Proteksi Admin terakhir diuji terpisah oleh `supabase/tests/manual/verify_last_admin_protection.sql`.
- Hasil yang diharapkan: `PASS: profiles.test.sql (...)`.

### 3. Row Level Security Matrix (SQL Editor)

- File: `supabase/tests/database/rls.test.sql`
- Cara: Salin isi file ke Supabase SQL Editor -> klik **Run**.
- Cakupan: seluruh 7 tabel untuk peran `anon`, `kasir` (termasuk penolakan `INSERT`/`UPDATE`/`DELETE` pada `categories`, `products`, `members`, dan penolakan baca/tulis langsung pada `orders`, `order_items`, `inventory_movements`), serta `admin` (CRUD master data, baca transaksi/ledger, tetap tidak bisa `INSERT` langsung ke `orders`/`order_items`/`inventory_movements`).
- Hasil yang diharapkan: `PASS: rls.test.sql (...)`.

### 4. Checkout RPC `create_sale` (SQL Editor)

- File: `supabase/tests/database/checkout.test.sql`
- Cara: Salin isi file ke Supabase SQL Editor -> klik **Run**.
- Cakupan: validasi keranjang/stok/pembayaran/member nonaktif, merge duplikat item, idempotency replay & conflict (`23505`), isolasi idempotency antar kasir, immutability snapshot `order_items`, dan `ON DELETE RESTRICT`.
- Hasil yang diharapkan: `PASS: checkout.test.sql (...)`.

### 5. Inventory RPC & Storage

Jalankan kedua tahap berikut secara berurutan:

#### 5a. Inventory RPC & Inspeksi Kebijakan Storage (SQL Editor)

- File: `supabase/tests/database/inventory_and_storage.test.sql`
- Cara: Salin isi file ke Supabase SQL Editor -> klik **Run**.
- Cakupan: `adjust_product_stock()`, ledger `inventory_movements`, konfigurasi `storage.buckets` (`product-images`, 2 MB, JPEG/PNG/WEBP), serta inspeksi read-only `pg_policies` pada `storage.objects` (tanpa DML SQL langsung ke `storage.objects`).
- Hasil yang diharapkan: `PASS: inventory_and_storage.test.sql (...)`.

#### 5b. Pengujian HTTP Storage API End-to-End (Node.js - PowerShell 7)

Jalankan dari `D:\POS`:

```powershell
node .\scripts\integration\verify-storage.mjs --confirm-cloud-test
```

- Cakupan: Admin upload PNG valid + public URL check, Kasir upload ditolak, MIME `text/plain` ditolak, file > 2 MB ditolak, Admin hapus objek uji.
- Pembersihan: otomatis menghapus objek uji di Storage dan akun Kasir sementara di blok `finally` (tidak perlu cleanup manual bila semua selesai normal).
- Hasil yang diharapkan: `PASS: verify-storage.mjs (5/5 skenario Storage HTTP berhasil).`

### 6. Checkout Concurrency (Node.js - PowerShell 7)

Jalankan dari `D:\POS`:

```powershell
node .\supabase\tests\database\checkout_concurrency.mjs --confirm-cloud-test
```

- Cakupan: 2 Kasir sementara mengeksekusi `public.create_sale()` secara paralel untuk 1 stok terakhir; memverifikasi tepat 1 sukses (invoice valid), 1 gagal dengan error stok `tidak cukup`, stok akhir `0`, tepat 1 baris `order_items`, dan 1 baris `inventory_movements`.
- Pembersihan otomatis: akun Kasir yang kalah dihapus otomatis di `finally`.

---

## Langkah Manual yang Tersisa

Satu-satunya langkah pembersihan manual setelah pengujian selesai adalah menghapus artefak transaksi dari langkah **6 (`checkout_concurrency.mjs`)**, karena `orders` dan `inventory_movements` sengaja bersifat immutable untuk client (`REVOKE DELETE` + `ON DELETE RESTRICT`):

1. Salin 5 nilai yang dicetak di bagian `[MANUAL CLEANUP DIPERLUKAN]` pada output `checkout_concurrency.mjs`:
   - `v_run_tag`
   - `v_order_id`
   - `v_product_id`
   - `v_category_id`
   - `v_winning_kasir_id`
2. Buka `supabase/tests/manual/cleanup_concurrency_test.sql`, tempel ke-5 nilai tersebut di blok `DECLARE`, lalu jalankan sekali di **Supabase SQL Editor**.
3. Pastikan muncul output `CLEANUP OK (tag=...)` dengan `admin_aktif` tetap utuh.
