# ZieMarket: Database Schema Design (Supabase PostgreSQL)

## 1. Design Principles
- **Integer Currency (IDR)**: All monetary values (`price`, `subtotal`, `total`, `paid_amount`) use PostgreSQL `BIGINT` (integer Rupiah). Floating-point types (`FLOAT`, `NUMERIC` fractions) are prohibited for currency.
- **Timezone Consistency**: All timestamps use `TIMESTAMPTZ NOT NULL DEFAULT NOW()`. Business-day boundaries and invoice date prefixes compute against `'Asia/Jakarta'` (WIB, UTC+7).
- **Strict Referential Integrity**: Historical transactions must remain immutable and accurate even if products or members are edited later. Deletion of referenced categories, products, or members is blocked at the database level (`ON DELETE RESTRICT`).
- **Atomic Checkout Source of Truth**: Stock validation, price lookup, total calculation, invoice numbering, stock deduction, and movement logging execute inside one PostgreSQL RPC function (`create_sale`).

---

## 2. Entity Relationship Overview

```text
auth.users (Supabase Auth)
    │ 1:1
    ▼
profiles (id UUID PK -> auth.users.id, name, role ['admin'|'kasir'])
    │ 1:N (cashier_id)            │ 1:N (user_id)
    ▼                             ▼
orders ◄─── N:1 (nullable) ─── members
    │ 1:N (CASCADE)               │
    ▼                             │
order_items ── N:1 (RESTRICT) ─► products ◄── N:1 (RESTRICT) ── categories
                                  ▲
                                  │ N:1 (RESTRICT)
                          inventory_movements ── N:1 (SET NULL) ──► orders
```

---

## 3. Table Specifications

### 3.1 `public.profiles`
Extends `auth.users` with display name and POS role. Created automatically via trigger or Edge Function when an admin provisions a user.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `UUID` | `PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE` | Matches Supabase Auth user ID |
| `name` | `TEXT` | `NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 255)` | Full display name |
| `email` | `TEXT` | `NOT NULL UNIQUE` | Mirrored from `auth.users.email` for fast admin search without exposing `auth` schema |
| `role` | `TEXT` | `NOT NULL CHECK (role IN ('admin', 'kasir'))` | Protected from self-modification |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Maintained by `set_updated_at` trigger |

### 3.2 `public.categories`
Preserves Laravel `categories` table.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | |
| `name` | `TEXT` | `NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 255)` | Case-insensitive uniqueness enforced via `UNIQUE (lower(trim(name)))` index |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

### 3.3 `public.products`
Preserves Laravel `products` table with stricter non-negative checks.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | |
| `name` | `TEXT` | `NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 255)` | |
| `description` | `TEXT` | `NOT NULL CHECK (char_length(description) <= 5000)` | Preserves Laravel validation limit |
| `category_id` | `BIGINT` | `NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT` | Required per Laravel `ProductController::rules()`; blocks deleting categories in use |
| `price` | `BIGINT` | `NOT NULL CHECK (price >= 0 AND price <= 9999999999)` | Integer IDR selling price |
| `stock` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK (stock >= 0)` | Current available stock |
| `image_path` | `TEXT` | `NULL` | Object path in Supabase Storage bucket `product-images` |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes:**
- `idx_products_category_id` on `(category_id)`
- `idx_products_stock` on `(stock)` (speeds up `stock = 0` dashboard alerts and stock status report filters)
- `idx_products_name` on `(name)`

### 3.4 `public.members`
Preserves Laravel `members` table.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | |
| `name` | `TEXT` | `NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 255)` | |
| `address` | `TEXT` | `NOT NULL CHECK (char_length(address) <= 1000)` | |
| `phone` | `TEXT` | `NOT NULL CHECK (char_length(phone) <= 20 AND phone ~ '^[0-9+\-\s()]+$')` | Matches Laravel phone regex |
| `email` | `TEXT` | `NOT NULL CHECK (char_length(email) <= 255)` | Unique case-insensitive index on `lower(trim(email))` |
| `status` | `TEXT` | `NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif', 'nonaktif'))` | Only `aktif` members selectable in POS |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes:**
- `idx_members_status` on `(status)`
- `idx_members_email_lower` unique on `(lower(trim(email)))`

### 3.5 `public.orders`
Preserves Laravel `orders` table and adds `cashier_id` (audit fix) and `idempotency_key` (duplicate checkout protection).

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | |
| `invoice_number` | `TEXT` | `NOT NULL UNIQUE` | Format: `INV-YYYYMMDD-00001` (Asia/Jakarta date + 5-digit sequence) |
| `member_id` | `BIGINT` | `NULL REFERENCES public.members(id) ON DELETE RESTRICT` | `NULL` represents `Pembeli umum` |
| `cashier_id` | `UUID` | `NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT` | **Improvement:** records the authenticated user who completed checkout |
| `total` | `BIGINT` | `NOT NULL CHECK (total >= 0)` | Sum of `order_items.subtotal`, computed server-side |
| `paid_amount` | `BIGINT` | `NOT NULL CHECK (paid_amount >= total)` | Cash tendered; DB enforces `paid_amount >= total` |
| `idempotency_key` | `UUID` | `NOT NULL UNIQUE` | **Improvement:** prevents duplicate sales on retry/double-click |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes:**
- `idx_orders_created_at_desc` on `(created_at DESC, id DESC)` (dashboard, history, transaction reports)
- `idx_orders_member_id` on `(member_id)`
- `idx_orders_cashier_id` on `(cashier_id)`

### 3.6 `public.order_items`
Immutable line-item snapshots preserving historical prices and names.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | |
| `order_id` | `BIGINT` | `NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE` | |
| `product_id` | `BIGINT` | `NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT` | Prevents deleting sold products |
| `product_name` | `TEXT` | `NOT NULL` | Snapshot of `products.name` at checkout time |
| `price` | `BIGINT` | `NOT NULL CHECK (price >= 0)` | Snapshot of `products.price` at checkout time |
| `quantity` | `INTEGER` | `NOT NULL CHECK (quantity > 0 AND quantity <= 100000)` | |
| `subtotal` | `BIGINT` | `NOT NULL CHECK (subtotal = price * quantity)` | Enforced arithmetic integrity |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes:**
- `idx_order_items_order_id` on `(order_id)`
- `idx_order_items_product_id` on `(product_id)`

### 3.7 `public.inventory_movements` (New Improvement)
Provides a traceable stock ledger not present in the original Laravel application.

| Column | Type | Constraints | Notes |
|---|---|---|---|
| `id` | `BIGINT` | `GENERATED ALWAYS AS IDENTITY PRIMARY KEY` | |
| `product_id` | `BIGINT` | `NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT` | |
| `quantity_change` | `INTEGER` | `NOT NULL CHECK (quantity_change <> 0)` | Negative for sales (`-qty`), positive for restocks |
| `movement_type` | `TEXT` | `NOT NULL CHECK (movement_type IN ('sale', 'restock', 'adjustment'))` | |
| `reason` | `TEXT` | `NULL CHECK (reason IS NULL OR char_length(reason) <= 500)` | Optional note for manual adjustments/restocks |
| `related_order_id` | `BIGINT` | `NULL REFERENCES public.orders(id) ON DELETE SET NULL` | Populated when `movement_type = 'sale'` |
| `user_id` | `UUID` | `NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT` | Actor responsible for stock delta |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | |

**Indexes:**
- `idx_inventory_movements_product_created` on `(product_id, created_at DESC)`
- `idx_inventory_movements_order` on `(related_order_id)`

---

## 4. Critical Checkout RPC Design (`public.create_sale`)

### Signature
```sql
public.create_sale(
  p_idempotency_key UUID,
  p_member_id BIGINT DEFAULT NULL,
  p_paid_amount BIGINT DEFAULT 0,
  p_items JSONB DEFAULT '[]'::JSONB
) RETURNS JSONB
```

### Atomic Execution Steps
1. **Caller Auth & Role Check**: Verify `auth.uid()` is non-null and `profiles.role IN ('admin', 'kasir')`. Reject otherwise with `42501`.
2. **Idempotency Check**: Query `orders` by `idempotency_key = p_idempotency_key`. If an order already exists for this caller (or same key), return the existing order payload without re-deducting stock.
3. **Payload Validation**: Ensure `p_items` is a non-empty JSON array where every item has positive integer `product_id` and `quantity` (`1..100000`), and `p_paid_amount >= 0`.
4. **Optional Member Check**: If `p_member_id IS NOT NULL`, verify member exists with `status = 'aktif'`.
5. **Merge Duplicate Items**: Aggregate `SUM(quantity)` grouped by `product_id`.
6. **Deterministic Row Locking**: Lock requested rows in `products` via `SELECT id, name, price, stock FROM products WHERE id = ANY(...) ORDER BY id ASC FOR UPDATE`. Ordering by `id ASC` eliminates circular deadlock risks between concurrent cashiers.
7. **Existence & Stock Verification**: Confirm every requested `product_id` exists and `product.stock >= requested_qty`. Raise a descriptive Indonesian domain error (`"Stok <nama> tidak cukup (tersisa <stok>)."`) on shortfall so the transaction rolls back completely.
8. **Server-Side Pricing & Payment Check**: Compute `subtotal = price * qty` and `total = SUM(subtotal)` purely from locked DB rows. Verify `p_paid_amount >= total`, else raise `"Uang diterima kurang dari total belanja."`.
9. **Invoice Number Generation**: Obtain next ID/sequence value and format `'INV-' || to_char(NOW() AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD') || '-' || lpad(seq_val::text, 5, '0')`.
10. **Atomic Writes**:
    - Insert into `orders` (`invoice_number`, `member_id`, `cashier_id = auth.uid()`, `total`, `paid_amount`, `idempotency_key`).
    - Insert snapshot rows into `order_items`.
    - Decrement `products.stock = stock - qty`.
    - Insert negative delta rows into `inventory_movements` (`movement_type = 'sale'`, `related_order_id = order.id`, `user_id = auth.uid()`).
11. **Return Trusted Receipt Payload**: Return JSON containing `order_id`, `invoice_number`, `total`, `paid_amount`, `change_amount = paid_amount - total`, `created_at`, and snapshot `items`.

---

## 5. Dashboard & Report Calculation Consistency
- **Today's Sales (`Omzet Hari Ini`)**: `COALESCE(SUM(total), 0)` where `(created_at AT TIME ZONE 'Asia/Jakarta')::date = (NOW() AT TIME ZONE 'Asia/Jakarta')::date`. Never uses `paid_amount`.
- **7-Day Sales Series**: Generated with PostgreSQL `generate_series` over the last 7 Jakarta calendar dates (inclusive of today) left-joined to grouped `orders` totals so zero-sale dates always return `0`.
- **Potential Stock Value (Product Report)**: `COALESCE(SUM(price * stock), 0)` reflecting retail selling value, matching `ProductReportController`.
- **Member Report Summary Cards**: Calculated across all members regardless of active table filters, preserving `MemberReportController` semantics.
