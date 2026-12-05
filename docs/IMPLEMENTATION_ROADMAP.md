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

## Phase 2 : Supabase Database, RLS, Storage & Checkout RPC (Completed: Artifacts & Static/Unit Validation)
- [x] Author 10 ordered version-controlled SQL migrations in `supabase/migrations/`:
  - Tables: `profiles`, `categories`, `products`, `members`, `orders` (with `cashier_id`, `idempotency_key`, `request_fingerprint`), `order_items`, `inventory_movements`.
  - Auth auto-provisioning trigger (`on_auth_user_created`, enforces `'kasir'` default, ignores client `user_metadata.role`) and email sync trigger.
  - Role helper functions (`current_user_role`, `is_admin`, `is_staff`) with `SECURITY DEFINER` and `SET search_path = ''`.
  - Profile protection & concurrent-safe last-admin trigger (`guard_profile_mutations` with `pg_advisory_xact_lock`).
  - Explicit least-privilege table/column grants and RLS policies across all 7 tables.
  - `product-images` public-read Storage bucket (2 MB, JPEG/PNG/WEBP) + admin-only write policies on `storage.objects`.
  - `public.create_sale()` atomic checkout RPC (deterministic `FOR UPDATE` locking, BIGINT overflow guard, cashier-scoped idempotency + SHA-256 fingerprint conflict check, `INV-YYYYMMDD-00001` Asia/Jakarta invoice generation) and `public.adjust_product_stock()` admin stock RPC.
- [x] Implement `supabase/functions/manage-users/index.ts` Edge Function with JWT + DB admin role verification and server-side service-role isolation.
- [x] Create `supabase/bootstrap/promote_first_admin.sql`, `supabase/config.toml`, `supabase/seed.sql`, and SQL + concurrency test suites in `supabase/tests/database/`.
- [x] Add provisional `src/types/database.types.ts`, typed Supabase client, env validation, centralized error translator, and service wrappers (`checkoutService`, `stockService`, `userManagementService`, `storageService`).
- [x] Document full local setup, bootstrap, testing, and hosted manual configuration in `docs/SUPABASE_SETUP.md`.
- [ ] **Pending Local Runtime Verification** (requires Docker + Supabase CLI on host): run `supabase start`, `supabase db reset`, execute all 5 SQL test files + `checkout_concurrency.mjs`, test `manage-users` locally, and regenerate `src/types/database.types.ts` via `supabase gen types typescript --local`.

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
