# ZieMarket

ZieMarket adalah aplikasi Point of Sale (POS) dan manajemen operasional toko modern yang dibangun ulang dari sistem Laravel 12 ke ekosistem React, TypeScript, Vite, Tailwind CSS, shadcn/ui, dan Supabase.

## Status Pengembangan Saat Ini
- **Fase 0 (Selesai):** Inspeksi sumber Laravel 12 dan dokumentasi arsitektur (`docs/` dan `DESIGN.md`).
- **Fase 1 (Selesai):** Fondasi proyek React + TypeScript + Vite, token desain, komponen UI reusable, application shell responsif, dan Dashboard pratinjau dengan state lengkap (data pratinjau, loading, kosong, error).
- **Fase 2 (Berikutnya):** Migrasi SQL Supabase, RLS, Storage policy, dan RPC checkout atomik `create_sale()`.
- **Fase 3 (Direncanakan):** Integrasi modul Autentikasi, Produk, Kategori, Member, Pengguna, Kasir / POS, Riwayat Transaksi, Laporan, dan Ekspor Excel/CSV.

## Dokumentasi Arsitektur
- [DESIGN.md](./DESIGN.md)
- [docs/PROJECT_BLUEPRINT.md](./docs/PROJECT_BLUEPRINT.md)
- [docs/DATABASE_SCHEMA.md](./docs/DATABASE_SCHEMA.md)
- [docs/SECURITY_AND_RLS.md](./docs/SECURITY_AND_RLS.md)
- [docs/UI_UX_GUIDELINES.md](./docs/UI_UX_GUIDELINES.md)
- [docs/IMPLEMENTATION_ROADMAP.md](./docs/IMPLEMENTATION_ROADMAP.md)

## Menjalankan Secara Lokal
```bash
npm install
cp .env.example .env
npm run dev
```

## Perintah Penting
- `npm run dev` : Menjalankan server pengembangan Vite
- `npm run build` : Type-check TypeScript dan build produksi
- `npm run lint` : Pemeriksaan ESLint
- `npm run test` : Menjalankan unit test Vitest

## Deployment
- SPA fallback telah disiapkan untuk **Vercel** (`vercel.json`) dan **Cloudflare Pages** (`public/_redirects`).
- Catatan lisensi/paket: Vercel Hobby hanya untuk proyek non-komersial (gunakan Vercel Pro atau Cloudflare Pages untuk operasional toko komersial). Supabase Free Tier dapat pause otomatis setelah 7 hari tanpa aktivitas; gunakan Supabase Pro untuk POS produksi harian.
