# ZieMarket: Project Blueprint (Phase 0)

## 1. Executive Summary
ZieMarket is a complete rebuild of an existing Laravel 12 + AdminLTE Point of Sale (POS) and store management system (`project_app-laravel_fileconcat.md`) into a modern React, TypeScript, Vite, Tailwind CSS, shadcn/ui, and Supabase application.

This blueprint separates:
1. **Verified Existing Functionality** (inspected directly in the Laravel 12 snapshot).
2. **Proposed Architectural & UX Improvements** (for ZieMarket JS + Supabase).
3. **Explicit Architectural Decisions & Migration Risks** (where behavior changes or requires server-side safeguards).

---

## 2. Verified Source Inspection Summary (Laravel 12 Snapshot)
The read-only reference snapshot (`project_app-laravel_fileconcat.md`, 112 files) was inspected across migrations, models, middleware, routes, controllers, exports, and Blade views.

### 2.1 Existing Technology Stack
- Backend: PHP `^8.2`, Laravel `^12.0`, Laravel Breeze `^2.4` (login only; public registration disabled)
- Excel/CSV Export: `maatwebsite/excel` `~3.1.0` (`PhpSpreadsheet`)
- Frontend: Blade templates, AdminLTE 4 (Bootstrap 5), Bootstrap Icons, SweetAlert2 alerts, inline SVG bar chart on Dashboard
- Database: Relational SQL (MySQL/SQLite via Eloquent migrations)

### 2.2 Existing Modules & Verified Business Logic

| Module | Verified Laravel Source | Preserved Business Rules |
|---|---|---|
| **Authentication** | `routes/auth.php`, `AuthenticatedSessionController.php`, `LoginRequest.php` | Email + password login only. Public registration is disabled. Rate-limited (5 failed attempts). Login rejected if `role` is not in `['admin', 'kasir']`. Post-login redirect: `admin` -> `/dashboard`, `kasir` -> `/orders`. |
| **Authorization** | `routes/web.php`, `EnsureUserHasRole.php`, `User.php` | Two roles: `admin`, `kasir`. Note: In Laravel `web.php`, `kasir` could access `/orders`, `/categories`, and `/products` CRUD. **See Section 3.1 for intentional ZieMarket security tightening.** |
| **Dashboard** | `DashboardController.php`, `dashboard/index.blade.php` | Admin-only. Uses local store timezone for "today". Computes: `todaySales` (`SUM(total)`, explicitly NOT `paid_amount`), `todayTransactions`, `totalProducts`, `totalMembers`, `outOfStockCount` (`stock = 0`), 7-day daily sales bar chart (days with zero sales shown as Rp0, compact `rb`/`jt` Y-axis labels), `recentOrders` (latest 5 with member or `'Pembeli umum'`), `topProducts` (top 5 by `SUM(order_items.quantity)`), and `outOfStockProducts` (up to 5 alphabetical where `stock = 0`). |
| **Products** | `ProductController.php`, `Product.php`, `products/*.blade.php` | CRUD with `name` (max 255), `description` (max 5000), `category_id` (required FK), `price` (bigint >= 0, max `9999999999`), `stock` (int >= 0), optional `image` (`jpg,jpeg,png,webp`, max 2048 KB). Search across `name`, `description`, and `category.name`. Pagination 10/page. Orphan image cleanup on DB failure; old image deleted only after DB update succeeds. Deletion blocked when referenced by `order_items` (`restrictOnDelete`). |
| **Categories** | `CategoryController.php`, `Category.php` | CRUD with unique `name` (max 255). Search by `name`, ordered alphabetically, 10/page. Deletion blocked if any product references the category (`restrictOnDelete` + pre-check). |
| **Members** | `MemberController.php`, `Member.php` | CRUD with `name`, `address` (max 1000), `phone` (max 20, regex `[0-9+\-\s()]+`), unique `email`, `status` (`aktif` / `nonaktif`). Search across all 5 fields, 10/page. Deletion blocked if member has orders (`restrictOnDelete` + pre-check). |
| **Users** | `UserController.php`, `User.php` | Admin-only CRUD with `name`, unique `email`, `password` (required min 8 on create; optional on update), `role` (`admin` / `kasir`). Protections: cannot demote self, cannot delete self, cannot delete or demote the last remaining `admin`. |
| **Cashier / POS** | `OrderController.php`, `orders/index.blade.php` | Product catalog (12/page, searchable by name/description/category). Optional customer dropdown showing only `status = 'aktif'` members (or `Pembeli umum`). Checkout wraps in `DB::transaction`, merges duplicate `product_id` quantities, locks rows via `lockForUpdate()`, validates stock, recalculates subtotals/total strictly from DB prices, validates `paid_amount >= total`, inserts `orders` + `order_items` snapshots, generates invoice `INV-YYYYMMDD-00001` (5-digit padded order ID), decrements stock, returns change (`paid_amount - total`). |
| **Transaction History** | `HistoryController.php`, `history/index.blade.php`, `history/receipt.blade.php` | Admin-only. Paginated (10/page), searchable by `invoice_number`, `member.name`, `order_items.product_name`, and literal `"pembeli umum"` (matches `member_id IS NULL`). Printable thermal-width (`320px`) receipt showing invoice, date, customer, cashier, itemized snapshots, total items, total, paid amount, and change. |
| **Transaction Report** | `TransactionReportController.php`, `TransactionsExport.php` | Admin-only. Filters: `start_date`, `end_date` (`>= start_date`), `search` (invoice, member name, `'pembeli umum'`). Summaries (filtered): `totalTransactions`, `totalSales`, `averageTransaction`, `totalItemsSold` (from `order_items.quantity`). Export `.xlsx` and `.csv`. |
| **Product Report** | `ProductReportController.php`, `ProductsExport.php` | Admin-only. Filters: `category_id`, `stock_status` (`all`, `available`, `out_of_stock`), `search`. Summaries (filtered): `totalProducts`, `totalStock`, `outOfStockProducts`, `potentialStockValue` (`SUM(price * stock)` using selling price, not COGS). Export `.xlsx` and `.csv`. |
| **Member Report** | `MemberReportController.php`, `MembersExport.php` | Admin-only. Filters: `search` (name, email, phone), `status` (`aktif`/`nonaktif`). Summaries (overall store totals, unaffected by filters): `totalMembers`, `activeMembers`, `inactiveMembers`, `membersWithOrders`. Table rows include `orders_count` and `total_spending` (`SUM(orders.total)`). Export `.xlsx` and `.csv`. |
| **Export Styling & Safety** | `StyledReportExport.php`, `SafeExport.php` | Formula injection protection (explicit string typing in Excel; leading `'` prefix in CSV for values starting with `= + - @ \t \r`). Forest-emerald header styling (`#183B32`, `#28745A`, `#E8F2EE`), metadata rows 1-4, frozen header row 5, auto-filter, landscape A4 print setup. |

### 2.3 Bugs & Technical Debt Discovered in Original Laravel Code
1. **Unreachable Product Delete Guard (`ProductController::destroy`)**: Calls `$product->delete()` *before* checking `$product->orderItems()->exists()`. PostgreSQL/MySQL FK restriction throws first, showing generic `"Produk gagal dihapus."` instead of `"Produk sudah pernah terjual dan tidak dapat dihapus."`.
2. **Missing Cashier Audit Column (`orders`)**: The `orders` table has no `cashier_id` (`user_id`). In `history/receipt.blade.php`, the receipt printed `auth()->user()->name` (the currently logged-in viewer!) instead of the cashier who actually processed the order.
3. **Model Method Typo (`OrderItem::oder()`)**: Misspelled relationship method name in `app/Models/OrderItem.php`.
4. **No Idempotency on Checkout**: Rapid double-submit or network retry on `POST /orders` could create duplicate transactions.
5. **No Inventory Audit Trail**: Stock changes (sales, manual restocks, edits) overwrite `products.stock` without historical movement records.
6. **Inconsistent Role Scope**: Laravel allowed `kasir` to mutate `products` and `categories` (creating risk of unauthorized price/stock manipulation).

---

## 3. Target JavaScript + Supabase Architecture

### 3.1 Verified Scope vs. Proposed Improvements

| Area | Original Laravel Behavior | ZieMarket Target Behavior | Classification |
|---|---|---|---|
| **Role Scope for `kasir`** | Allowed `/orders`, `/products` CRUD, `/categories` CRUD | Allowed `/cashier` (POS), read products, read active members, invoke `create_sale()` RPC. Cannot mutate products, categories, stock, users, or view admin reports. | **Intentional Security Improvement** (per project spec §9.B) |
| **Order Cashier Attribution** | Not stored on `orders`; receipt showed viewer's name | `orders.cashier_id` references `profiles(id)` set server-side from `auth.uid()` inside `create_sale()`. | **Bug Fix & Audit Improvement** |
| **Checkout Atomicity & Locking** | Laravel `DB::transaction` + `lockForUpdate()` | PostgreSQL RPC `create_sale()` with `SELECT ... FOR UPDATE` ordered by `product_id` (prevents deadlocks) + cashier-scoped `(cashier_id, idempotency_key)` + SHA-256 `request_fingerprint` conflict detection. | **Preserved & Hardened** |
| **Inventory Traceability** | None | `inventory_movements` table logging `sale`, `restock`, and `adjustment` deltas with `related_order_id` and `user_id`. | **New Improvement** |
| **User Management** | Direct Eloquent `User::create/update/delete` | Supabase Edge Function (`manage-users`) using `service_role` strictly server-side after verifying caller JWT has `admin` role. | **Architectural Decision** |
| **Reports & Exports** | Server-side PhpSpreadsheet `.xlsx` + `.csv` | Client-side ExcelJS `.xlsx` (matching emerald styling, metadata header, IDR formatting, formula-injection escaping) + UTF-8 BOM `.csv` export from RLS-authorized Supabase queries. | **Preserved & Modernized** |
| **Dashboard Top Products** | Preserved (`topProducts` top 5 by unit quantity) | Included on Dashboard alongside 7-day chart, recent transactions, and out-of-stock list. | **Verified Existing Feature Preserved** |

### 3.2 Frontend Application Architecture
```text
src/
├── app/                # Router setup, QueryClient provider, root App shell
├── components/
│   ├── ui/             # Reusable shadcn/ui-pattern primitives (Button, Badge, Dialog, Card, Input, Table, Skeleton, Toast)
│   ├── layout/         # AppShell, Sidebar, Topbar, MobileNavDrawer, MobileBottomNav, PageHeader
│   └── shared/         # StateCard (loading/empty/error), DataTable wrapper, ConfirmDialog, CurrencyText
├── features/
│   ├── dashboard/      # DashboardPage, preview dataset (Phase 1), SalesChart, OutOfStockPanel, RecentOrdersTable, TopProductsPanel, ReceiptPreviewDialog
│   ├── auth/           # Phase 3
│   ├── products/       # Phase 3
│   ├── categories/     # Phase 3
│   ├── members/        # Phase 3
│   ├── users/          # Phase 3
│   ├── cashier/        # Phase 3
│   ├── transactions/   # Phase 3
│   └── reports/        # Phase 3
├── lib/                # Typed Supabase client, env validation, centralized error normalization, cn(), Indonesian currency & Asia/Jakarta date formatters
├── services/           # Typed RPC/Edge Function/Storage wrappers (checkoutService, stockService, userManagementService, storageService)
├── stores/             # Zustand client UI store (sidebar collapsed state, Phase 1 preview role & view state, toast notifications)
├── types/              # Domain TypeScript types + provisional database.types.ts (to regenerate via Supabase CLI)
└── main.tsx            # Entry point
```

### 3.3 Hosting Strategy & Plan Limitations
- **Frontend**: Static Vite SPA deployable to **Vercel** or **Cloudflare Pages** (zero vendor lock-in; SPA fallback configured via `vercel.json` and `public/_redirects`).
- **Backend**: **Supabase** (PostgreSQL + Auth + Storage + Edge Functions).
- **Important Commercial Plan Limitations (Honest Disclosure)**:
  - **Vercel Hobby** is restricted to non-commercial personal projects; commercial store POS deployment requires **Vercel Pro** or **Cloudflare Pages** (which permits commercial sites on its Free tier within request/bandwidth limits).
  - **Supabase Free Tier** pauses inactive projects after 7 days of no activity, caps database storage at 500 MB, and has no automated daily backups (PITR). For live retail POS operations, **Supabase Pro** is recommended to prevent auto-pausing and ensure daily backups.

---

## 4. Migration Risks & Mitigations
1. **Timezone Drift on Daily Aggregation**: PostgreSQL stores `timestamptz` in UTC. Grouping by `DATE(created_at)` directly would split Indonesian business days at 07:00 WIB. **Mitigation**: All date grouping and "today" filters convert explicitly using `created_at AT TIME ZONE 'Asia/Jakarta'`.
2. **Concurrent Checkout Deadlocks**: Two cashiers checking out overlapping products in different cart orders could deadlock row locks. **Mitigation**: `create_sale()` locks products in deterministic `ORDER BY id ASC FOR UPDATE`.
3. **Orphaned Storage Images**: Uploading an image before inserting a product row can leave orphan files if DB insert fails. **Mitigation**: Follow Laravel's verified cleanup pattern (delete uploaded storage object in `catch` block; delete old image only after DB update succeeds).
4. **Privilege Escalation via Client Profile Update**: Allowing users to update their own `profiles` row could let a cashier change `role` to `admin`. **Mitigation**: RLS `UPDATE` policy + `BEFORE UPDATE` trigger blocks any `role` mutation unless performed via service-role Edge Function with last-admin protection.
