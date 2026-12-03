# ZieMarket: Implementation Roadmap

## Phase 0 : Source Inspection & Architectural Blueprint (Current Execution)
- [x] Inspect read-only Laravel 12 snapshot (`project_app-laravel_fileconcat.md`) across migrations, models, controllers, middleware, routes, exports, and Blade views.
- [x] Document verified existing business rules, discovered bugs, and intentional improvements.
- [x] Establish visual identity and verified WCAG AA color tokens (`DESIGN.md`).
- [x] Author `PROJECT_BLUEPRINT.md`, `DATABASE_SCHEMA.md`, `SECURITY_AND_RLS.md`, `UI_UX_GUIDELINES.md`, and `IMPLEMENTATION_ROADMAP.md`.

## Phase 1 : Project Foundation & Responsive Dashboard Shell (Current Execution)
- [x] Initialize React 19 + TypeScript + Vite + Tailwind CSS v4 directly in workspace root (`d:\POS`).
- [x] Configure shadcn/ui conventions, Radix UI primitives (`Dialog`, `DropdownMenu`, `Tooltip`), Lucide icons, React Router, TanStack Query, Zustand, React Hook Form, Zod, Recharts, and Supabase client scaffold.
- [x] Centralize design tokens (`Plus Jakarta Sans` + `IBM Plex Mono`, warm alabaster & deep emerald palette) and accessible base styles.
- [x] Build responsive Application Shell: collapsible desktop sidebar, topbar with breadcrumbs & profile/preview-role menu, tablet/mobile accessible drawer, and mobile bottom navigation.
- [x] Build polished ZieMarket Dashboard with clearly labeled Phase 1 preview data, interactive state switcher (`Data Pratinjau`, `Memuat`, `Kosong`, `Gagal Muat`), 7-day Recharts sales bar chart, Out-of-Stock alert panel, Recent Transactions ledger with interactive Receipt Preview dialog, and Top Products ranking.
- [x] Build honest Phase 3 roadmap destination pages for upcoming modules (zero dead links).
- [x] Configure SPA deployment fallbacks (`vercel.json`, `public/_redirects`) and `.env.example`.
- [x] Verify dev server, responsive layouts (`1440px`, `1024px`, `768px`, `390px`, `360px`), keyboard/click-through QA, Vitest unit tests, and production `vite build`.

---

## Phase 2 : Supabase Database, RLS, Storage & Checkout RPC (Next)
- [ ] Write version-controlled SQL migrations in `supabase/migrations/`:
  - Tables: `profiles`, `categories`, `products`, `members`, `orders`, `order_items`, `inventory_movements`.
  - Constraints, triggers (`set_updated_at`, `protect_profile_role`, `protect_last_admin`), and indexes.
  - RLS policies for `admin` and `kasir` across all tables.
  - `product-images` Storage bucket and policies.
  - `public.create_sale()` atomic checkout RPC with deterministic `FOR UPDATE` locking and `idempotency_key`.
  - Admin-only dashboard aggregation RPC (`get_dashboard_summary`) using `Asia/Jakarta` calendar boundaries.
- [ ] Implement `supabase/functions/manage-users` Edge Function for secure Auth Admin user CRUD.
- [ ] Write initial admin bootstrap script and database integration tests (including concurrent checkout and idempotency tests).

---

## Phase 3 : Full Business Module Integration (Ordered)
1. **Authentication**: Login page, session hydration, role-based route protection (`admin` -> `/`, `kasir` -> `/cashier`), sign-out.
2. **Categories**: CRUD, search, pagination, in-use delete protection.
3. **Products**: CRUD, search, category/stock filters, pagination, Supabase Storage image upload with orphan cleanup, sold-product delete protection, stock restock/adjustment with `inventory_movements`.
4. **Members**: CRUD, search, pagination, active/inactive status toggle, order-history delete protection.
5. **User Management (Admin only)**: Account creation, role editing, optional password reset, deletion via `manage-users` Edge Function (self & last-admin guards).
6. **Cashier / POS**: Responsive desktop split-pane + mobile catalog with floating cart sheet, active member selector, live preview calculation, `create_sale()` RPC submission with idempotency key, post-checkout receipt dialog & print.
7. **Transaction History**: Search by invoice/member/product/`pembeli umum`, pagination, itemized snapshot viewer, printable `320px` thermal receipt.
8. **Dashboard Integration**: Replace Phase 1 preview data with live TanStack Query hooks calling Supabase RPCs.
9. **Reports & Exports**: Transaction, Product, and Member reports with verified filters, summary cards, ExcelJS styled `.xlsx` export, and formula-safe UTF-8 BOM `.csv` export.

---

## Phase 4 : QA, E2E Verification & Production Deployment
- [ ] Automated Vitest unit tests for currency/date formatting, Zod schemas, cart calculations, and CSV/Excel formula sanitization.
- [ ] Playwright end-to-end tests covering auth, role isolation, product CRUD, POS checkout (including insufficient stock, insufficient cash, empty cart, duplicate submit), and report exports.
- [ ] Responsive visual verification across `1440px`, `1024px`, `768px`, `390px`, `360px` and 200% zoom check.
- [ ] Production deployment to Vercel / Cloudflare Pages connected to production Supabase project.
