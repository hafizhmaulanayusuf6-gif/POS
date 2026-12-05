# ZieMarket: Database Schema Design (Supabase PostgreSQL)

## 1. Design Principles
- **Integer Currency (IDR)**: All monetary values (`price`, `subtotal`, `total`, `paid_amount`) use PostgreSQL `BIGINT` (integer Rupiah). Floating-point types are prohibited for currency.
- **Timezone Consistency**: All timestamps use `TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()`. Business-day boundaries and invoice date prefixes compute explicitly against `'Asia/Jakarta'` (WIB, UTC+7).
- **Strict Referential Integrity**: Historical transactions remain immutable even if products or members change later. Deletion of referenced categories, products, members, or operators is blocked at the database level (`ON DELETE RESTRICT`).
- **Atomic Checkout Source of Truth**: Stock validation, price lookup, total calculation, idempotency verification, invoice numbering, stock deduction, and movement logging execute inside one PostgreSQL RPC (`public.create_sale`).

---

## 2. Ordered SQL Migrations (`supabase/migrations/`)

| File | Responsibility |
|---|---|
| `20261204000100_create_extensions_and_types.sql` | Reusable `public.set_updated_at()` trigger function (`SET search_path = ''`) |
| `20261204000200_create_profiles_and_auth_triggers.sql` | `public.profiles` table, `on_auth_user_created` trigger (enforces `'kasir'` default), and `on_auth_user_email_updated` sync trigger |
| `20261204000300_create_master_data_tables.sql` | `public.categories`, `public.products`, `public.members`, constraints, indexes, `updated_at` triggers |
| `20261204000400_create_transaction_tables.sql` | `public.orders` (with `cashier_id`, `idempotency_key`, `request_fingerprint`) and `public.order_items` |
| `20261204000500_create_inventory_movements.sql` | `public.inventory_movements` with movement-type semantic CHECK constraint |
| `20261204000600_create_role_helper_functions.sql` | `public.current_user_role()`, `public.is_admin()`, `public.is_staff()` (`SECURITY DEFINER`, `SET search_path = ''`) |
| `20261204000700_create_profile_protection_triggers.sql` | `public.guard_profile_mutations()` preventing self-promotion and concurrent last-admin demotion/deletion via `pg_advisory_xact_lock` |
| `20261204000800_create_rls_policies_and_grants.sql` | Explicit least-privilege `REVOKE`/`GRANT` statements and RLS policies on all 7 tables |
| `20261204000900_create_storage_configuration.sql` | `product-images` public-read Storage bucket (2 MB, JPEG/PNG/WEBP) + admin-only write policies on `storage.objects` |
| `20261204001000_create_checkout_and_stock_functions.sql` | `public.create_sale()` atomic POS checkout RPC and `public.adjust_product_stock()` admin restock/adjustment RPC |

---

## 3. Entity Relationship Overview

```text
auth.users (Supabase Auth)
    │ 1:1 (ON DELETE CASCADE -> guarded by last-admin trigger)
    ▼
profiles (id UUID PK, name, email, role ['admin'|'kasir'])
    │ 1:N (cashier_id, RESTRICT)   │ 1:N (user_id, RESTRICT)
    ▼                              ▼
orders ◄─── N:1 (nullable, RESTRICT) ─── members
    │ 1:N (CASCADE)
    ▼
order_items ── N:1 (RESTRICT) ─► products ◄── N:1 (RESTRICT) ── categories
                                  ▲
                                  │ N:1 (RESTRICT)
                          inventory_movements ── N:1 (SET NULL) ──► orders
```

---

## 4. Table Specifications

### 4.1 `public.profiles`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE` | Matches `auth.users.id` |
| `name` | `TEXT` | `NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 255)` | Editable by self (via column-level `UPDATE (name)` grant) or admin Edge Function |
| `email` | `TEXT` | `NOT NULL`, unique case-insensitive index `idx_profiles_email_lower` | Mirrored from `auth.users.email` |
| `role` | `TEXT` | `NOT NULL DEFAULT 'kasir' CHECK (role IN ('admin', 'kasir'))` | Client-supplied `user_metadata.role` is ignored; protected by grant + trigger |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Maintained by `trg_profiles_set_updated_at` |

### 4.2 `public.categories`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | |
| `name` | `TEXT` | `NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 255)` | Case-insensitive unique index `idx_categories_name_lower` |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### 4.3 `public.products`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | |
| `name` | `TEXT` | `NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 255)` | Indexed (`idx_products_name`) |
| `description` | `TEXT` | `NOT NULL CHECK (char_length(description) <= 5000)` | |
| `category_id` | `BIGINT` | `NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT` | Indexed (`idx_products_category_id`) |
| `price` | `BIGINT` | `NOT NULL CHECK (price >= 0 AND price <= 9999999999)` | Integer IDR selling price |
| `stock` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK (stock >= 0)` | Indexed (`idx_products_stock`) |
| `image_path` | `TEXT` | `NULL CHECK (image_path IS NULL OR char_length(btrim(image_path)) > 0)` | Object path inside `product-images` bucket |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### 4.4 `public.members`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | |
| `name` | `TEXT` | `NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 255)` | |
| `address` | `TEXT` | `NOT NULL CHECK (char_length(btrim(address)) BETWEEN 1 AND 1000)` | |
| `phone` | `TEXT` | `NOT NULL CHECK (char_length(btrim(phone)) BETWEEN 1 AND 20 AND phone ~ '^[0-9+\-\s()]+$')` | Matches Laravel validation regex |
| `email` | `TEXT` | `NOT NULL CHECK (char_length(btrim(email)) BETWEEN 3 AND 255)` | Case-insensitive unique index `idx_members_email_lower` |
| `status` | `TEXT` | `NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif', 'nonaktif'))` | Indexed (`idx_members_status`); Kasir can read only `aktif` |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### 4.5 `public.orders`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | Numeric suffix of `invoice_number` |
| `invoice_number` | `TEXT` | `NOT NULL UNIQUE CHECK (invoice_number ~ '^INV-[0-9]{8}-[0-9]{5,}$')` | Format `INV-YYYYMMDD-00001` (`Asia/Jakarta`) |
| `member_id` | `BIGINT` | `NULL REFERENCES public.members(id) ON DELETE RESTRICT` | `NULL` = `Pembeli umum`; partial index `idx_orders_member_id` |
| `cashier_id` | `UUID` | `NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT` | Derived strictly from `auth.uid()` inside `create_sale()` |
| `total` | `BIGINT` | `NOT NULL CHECK (total >= 0)` | Authoritative DB-computed sum of `order_items.subtotal` |
| `paid_amount` | `BIGINT` | `NOT NULL CHECK (paid_amount >= total)` | Cash tendered |
| `idempotency_key` | `UUID` | `NOT NULL`, `UNIQUE (cashier_id, idempotency_key)` | Scoped per cashier (`uq_orders_cashier_idempotency`) |
| `request_fingerprint` | `TEXT` | `NOT NULL CHECK (char_length(request_fingerprint) = 64)` | Deterministic SHA-256 hex of canonical cart + member + paid amount |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | Composite index `idx_orders_created_at_id_desc` |

### 4.6 `public.order_items`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | |
| `order_id` | `BIGINT` | `NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE` | Indexed (`idx_order_items_order_id`) |
| `product_id` | `BIGINT` | `NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT` | Indexed (`idx_order_items_product_id`) |
| `product_name` | `TEXT` | `NOT NULL CHECK (char_length(btrim(product_name)) BETWEEN 1 AND 255)` | Immutable snapshot at sale time |
| `price` | `BIGINT` | `NOT NULL CHECK (price >= 0 AND price <= 9999999999)` | Immutable snapshot at sale time |
| `quantity` | `INTEGER` | `NOT NULL CHECK (quantity > 0 AND quantity <= 100000)` | |
| `subtotal` | `BIGINT` | `NOT NULL CHECK (subtotal = price * quantity)` | |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

### 4.7 `public.inventory_movements`
| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | |
| `product_id` | `BIGINT` | `NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT` | Indexed (`product_id, created_at DESC`) |
| `quantity_change` | `INTEGER` | `NOT NULL CHECK (quantity_change <> 0)` | Negative for `sale`, positive for `restock`, non-zero for `adjustment` |
| `movement_type` | `TEXT` | `NOT NULL CHECK (movement_type IN ('sale', 'restock', 'adjustment'))` | Combined with `chk_inventory_movements_semantics` |
| `reason` | `TEXT` | `NULL CHECK (reason IS NULL OR char_length(reason) <= 500)` | |
| `related_order_id` | `BIGINT` | `NULL REFERENCES public.orders(id) ON DELETE SET NULL` | Required for `sale`, `NULL` for `restock`/`adjustment` |
| `user_id` | `UUID` | `NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT` | Actor responsible for stock delta |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT now()` | |

---

## 5. RPC Contracts

### 5.1 `public.create_sale`
```sql
public.create_sale(
  p_items JSONB,            -- Array of { "product_id": BIGINT, "quantity": INTEGER }
  p_member_id BIGINT DEFAULT NULL,
  p_paid_amount BIGINT DEFAULT 0,
  p_idempotency_key UUID DEFAULT NULL
) RETURNS JSONB
```
- **Why `p_member_id` is `BIGINT`**: Matches `public.members.id` (`BIGINT GENERATED ALWAYS AS IDENTITY`) and preserves Laravel's numeric ID conventions and existing frontend types.
- **Idempotency**: Acquires `pg_advisory_xact_lock(hashtextextended(cashier_id || ':' || idempotency_key, 0))` and verifies `(cashier_id, idempotency_key)` against `request_fingerprint` (SHA-256 of canonical normalized cart + member + payment). Identical retries return `idempotent_replay: true` without re-deducting stock; conflicting payloads raise `23505`.
- **Concurrency & Deadlock Prevention**: Locks product rows in deterministic `ORDER BY id ASC FOR UPDATE`.
- **Overflow Safety**: Computes subtotals and totals in `NUMERIC(30, 0)` and validates `<= 9223372036854775807` before casting to `BIGINT`.
- **Invoice Generation**: Draws `v_order_id := nextval(pg_get_serial_sequence('public.orders', 'id'))` and builds `'INV-' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD') || '-' || lpad(v_order_id::text, 5, '0')` atomically.

### 5.2 `public.adjust_product_stock`
```sql
public.adjust_product_stock(
  p_product_id BIGINT,
  p_quantity_change INTEGER,
  p_movement_type TEXT, -- 'restock' | 'adjustment'
  p_reason TEXT DEFAULT NULL
) RETURNS JSONB
```
- Admin-only (`public.is_admin()`), locks product row `FOR UPDATE`, prevents negative resulting stock, updates `products.stock`, and writes the matching `public.inventory_movements` row atomically.
