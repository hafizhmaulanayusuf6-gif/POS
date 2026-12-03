# ZieMarket: Security, Authorization, and RLS Architecture

## 1. Security Model Overview
Frontend routing guards (`React Router`) provide UX flow control only and are **never** treated as a security boundary. All data access and mutations are enforced at the database layer via **PostgreSQL Row Level Security (RLS)**, hardened **`SECURITY DEFINER`** functions, **Supabase Storage policies**, and a server-side **Supabase Edge Function** for Auth Admin operations.

---

## 2. Role Access Matrix

> **Note on Migration Change from Laravel:** In the original Laravel `routes/web.php`, `kasir` could access `products` and `categories` CRUD. Per ZieMarket's tightened security requirements (§9.B), `kasir` is restricted to read-only catalog/member lookup and POS checkout via `create_sale()`.

| Capability / Resource | Anonymous | `kasir` | `admin` | Enforcement Mechanism |
|---|---|---|---|---|
| Public Sign-Up | Denied | Denied | Denied | Supabase Auth signups disabled (`enable_signup = false`) |
| Sign In / Sign Out | Sign In only | Allowed | Allowed | Supabase Auth + profile role verification |
| Own Profile (`SELECT`) | Denied | Own row only | All rows | RLS on `public.profiles` |
| Profile Role Update | Denied | Denied | Edge Function only | RLS blocks client `role` changes + DB trigger |
| `categories` (`SELECT`) | Denied | Allowed | Allowed | RLS on `public.categories` |
| `categories` (`INSERT/UPDATE/DELETE`) | Denied | Denied | Allowed | RLS checks `is_admin()` |
| `products` (`SELECT`) | Denied | Allowed | Allowed | RLS on `public.products` |
| `products` (`INSERT/UPDATE/DELETE`) | Denied | Denied | Allowed | RLS checks `is_admin()` |
| `members` (`SELECT`) | Denied | Active only (`status = 'aktif'`) | All rows | RLS on `public.members` |
| `members` (`INSERT/UPDATE/DELETE`) | Denied | Denied | Allowed | RLS checks `is_admin()` |
| `orders` / `order_items` (`SELECT`) | Denied | Own cashier orders (optional receipt lookup) | All rows | RLS on `orders` and `order_items` |
| `orders` / `order_items` (`INSERT/UPDATE/DELETE`) | Denied | Direct table write Denied; use `create_sale()` RPC | Direct table write Denied; use `create_sale()` RPC | No `INSERT/UPDATE/DELETE` RLS policies on `orders`/`order_items`; writes occur only inside `create_sale()` |
| `inventory_movements` (`SELECT`) | Denied | Denied | Allowed | RLS checks `is_admin()` |
| `inventory_movements` (`INSERT`) | Denied | Via `create_sale()` only | Via `create_sale()` or stock adjustment RPC | Controlled database functions only |
| Dashboard & Reports | Denied | Denied | Allowed | Admin-only RPCs / views + RLS |
| User Account Provisioning / Deletion | Denied | Denied | Edge Function (`manage-users`) | Edge Function verifies caller JWT + `admin` role, uses `service_role` server-side |
| Product Images (`Storage`) | Denied | Read only | Read, Upload, Delete | Storage bucket RLS policies (`product-images`) |

---

## 3. PostgreSQL Helper Functions & Hardening

### Role Helper (`public.current_user_role()`)
```sql
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;
```
- `SET search_path = public, pg_temp` prevents search-path hijacking.
- `REVOKE ALL ON FUNCTION ... FROM PUBLIC;` followed by `GRANT EXECUTE ... TO authenticated;` ensures unauthenticated callers cannot invoke internal helpers or `create_sale()`.
- Every `SECURITY DEFINER` function explicitly checks `auth.uid() IS NOT NULL` and verifies the caller's role from `public.profiles` before touching any table.

### Self-Promotion & Last-Admin Protection
1. **No client `INSERT` / `DELETE` on `public.profiles`**.
2. **Prevent role escalation trigger** (`protect_profile_role`): Before any `UPDATE` on `public.profiles`, if `NEW.role IS DISTINCT FROM OLD.role` and the session is not `service_role`, raise an exception.
3. **Last-admin guard**: Enforced both in the `manage-users` Edge Function and in a PostgreSQL `BEFORE UPDATE OR DELETE` trigger on `public.profiles`:
   - Reject deleting or demoting a user with `role = 'admin'` if `COUNT(*) WHERE role = 'admin' <= 1`.
   - Reject self-demotion and self-deletion (`target_user_id = caller_id`).

---

## 4. Supabase Storage Policy (`product-images`)
- **Bucket**: `product-images` (non-public or controlled read; signed/authenticated access preferred, or public read with strict admin-only write).
- **Allowed MIME types**: `image/jpeg`, `image/png`, `image/webp`.
- **Max file size**: `2 MB` (matching Laravel's `max:2048` KB rule).
- **Policies**:
  - `SELECT`: Authenticated users (`admin` and `kasir`) so POS catalog thumbnails render.
  - `INSERT`, `UPDATE`, `DELETE`: Strictly `public.current_user_role() = 'admin'`.

---

## 5. First Admin Provisioning & Secret Hygiene
- **Never expose `SUPABASE_SERVICE_ROLE_KEY`** in `VITE_*` variables or any browser bundle. Frontend uses only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (publishable key).
- **Initial Admin Bootstrap**: Provision the first admin account via a one-time CLI/SQL setup script or Supabase Dashboard Auth Users + `profiles` insert (`role = 'admin'`), documented in `README.md`.
- **Public Registration Disabled**: In Supabase Auth settings (`Authentication -> Providers -> Email`), disable open sign-ups so all accounts are created exclusively by an existing `admin`.
- **CSV / Excel Formula Injection Protection**: Port Laravel's `SafeExport` behavior into the frontend ExcelJS/CSV exporter by escaping any cell string beginning with `=`, `+`, `-`, `@`, `\t`, or `\r`.
