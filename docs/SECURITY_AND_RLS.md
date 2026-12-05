# ZieMarket: Security, Authorization, and RLS Architecture

## 1. Security Model Overview
Frontend routing (`React Router`) provides UX flow control only and is **never** a security boundary. All data access, stock mutations, and user account management are enforced at the PostgreSQL and Supabase Edge Function layers using:
- Explicit least-privilege table and column grants (`REVOKE ALL` followed by minimal `GRANT`)
- PostgreSQL Row Level Security (RLS) on all 7 application tables
- Hardened `SECURITY DEFINER` functions with empty `SET search_path = ''` and schema-qualified references
- Trigger-enforced profile protection and concurrent-safe last-admin locking (`pg_advisory_xact_lock`)
- Server-side Edge Function (`manage-users`) with JWT verification enabled (`verify_jwt = true`)

---

## 2. Role Access Matrix (Implemented in Migration `000800` & `000900`)

> **Migration Note from Laravel:** In the original Laravel `routes/web.php`, `kasir` could access `products` and `categories` CRUD. ZieMarket intentionally tightens `kasir` to read-only catalog/active-member lookup and POS checkout via `public.create_sale()`.

| Resource / Operation | Anonymous (`anon`) | `kasir` | `admin` | Enforcement Layer |
|---|---|---|---|---|
| Public Sign-Up | Denied | Denied | Denied | `enable_signup = false` in `supabase/config.toml` & Supabase Dashboard Auth settings |
| `profiles` (`SELECT`) | Denied | Own row only | All rows | `GRANT SELECT` + RLS `profiles_select_admin_or_self` |
| `profiles` (`UPDATE name`) | Denied | Own row only | Own row only | Column-level `GRANT UPDATE (name)` + RLS + `guard_profile_mutations()` |
| `profiles` (`UPDATE role/email`) | Denied | Denied | Edge Function (`service_role`) only | Revoked at grant level + blocked by `guard_profile_mutations()` |
| `categories` (`SELECT`) | Denied | Allowed | Allowed | `GRANT SELECT` + RLS `categories_select_staff` |
| `categories` (`INSERT/UPDATE/DELETE`) | Denied | Denied | Allowed | RLS `is_admin()` |
| `products` (`SELECT`) | Denied | Allowed | Allowed | `GRANT SELECT` + RLS `products_select_staff` |
| `products` (`INSERT/UPDATE/DELETE`) | Denied | Denied | Allowed | RLS `is_admin()` (`ON DELETE RESTRICT` blocks sold products) |
| `members` (`SELECT`) | Denied | Active only (`status = 'aktif'`) | All rows (`aktif` + `nonaktif`) | RLS `members_select_admin_or_active_kasir` |
| `members` (`INSERT/UPDATE/DELETE`) | Denied | Denied | Allowed | RLS `is_admin()` (`ON DELETE RESTRICT` blocks members with orders) |
| `orders` (`SELECT`) | Denied | Denied | All rows | RLS `orders_select_admin` (kasir receives receipt directly from `create_sale()`) |
| `orders` (`INSERT/UPDATE/DELETE`) | Denied | Denied | Denied | Direct write grants revoked; writes occur exclusively inside `create_sale()` |
| `order_items` (`SELECT`) | Denied | Denied | All rows | RLS `order_items_select_admin` |
| `order_items` (`INSERT/UPDATE/DELETE`) | Denied | Denied | Denied | Direct write grants revoked; writes occur exclusively inside `create_sale()` |
| `inventory_movements` (`SELECT`) | Denied | Denied | All rows | RLS `inventory_movements_select_admin` |
| `inventory_movements` (`INSERT/UPDATE/DELETE`) | Denied | Denied | Denied | Direct write grants revoked; writes occur exclusively via `create_sale()` and `adjust_product_stock()` |
| RPC `create_sale()` | Denied | Allowed | Allowed | `REVOKE FROM PUBLIC, anon`; `GRANT TO authenticated`; checks `role IN ('admin', 'kasir')` |
| RPC `adjust_product_stock()` | Denied | Denied | Allowed | `REVOKE FROM PUBLIC, anon`; `GRANT TO authenticated`; checks `public.is_admin()` |
| Storage `product-images` (`SELECT`) | Allowed (public catalog) | Allowed | Allowed | Bucket `public = true` + `storage.objects` SELECT policy |
| Storage `product-images` (`INSERT/UPDATE/DELETE`) | Denied | Denied | Allowed | `storage.objects` policies requiring `public.is_admin()` + 2 MB & MIME limits |
| Edge Function `manage-users` | Denied (401) | Denied (403) | Allowed | `verify_jwt = true` + caller JWT check + DB `profiles.role = 'admin'` check |

---

## 3. Hardened `SECURITY DEFINER` Functions & Justification
Every `SECURITY DEFINER` function pins `SET search_path = ''`, qualifies every object (`public.*`, `pg_catalog.*`, `auth.*`), revokes execution from `PUBLIC` and `anon`, and serves a documented boundary:

1. `public.handle_new_auth_user()` & `public.sync_auth_user_email()` (trigger functions, revoked from all client roles): Runs inside `auth.users` triggers to create default `'kasir'` profiles and sync email changes while ignoring any client-controlled `user_metadata.role`.
2. `public.current_user_role()`, `public.is_admin()`, `public.is_staff()` (granted to `authenticated, service_role`): Reads `public.profiles` for `auth.uid()` without triggering recursive RLS evaluation on `public.profiles`.
3. `public.create_sale(...)` (granted to `authenticated`): Sole write boundary for `orders`, `order_items`, sale `inventory_movements`, and cashier stock deductions on `products`. Never trusts frontend prices, totals, or cashier IDs.
4. `public.adjust_product_stock(...)` (granted to `authenticated`, checks `public.is_admin()`): Sole write boundary for admin `restock` and `adjustment` records in `inventory_movements` coupled atomically with `products.stock`.

---

## 4. Profile Protection & Concurrent Last-Admin Guard (`guard_profile_mutations`)
- Attached as `BEFORE UPDATE OR DELETE ON public.profiles`.
- Rejects any `role` or `email` update unless executed by a trusted server/DB role (`postgres`, `supabase_admin`, `supabase_auth_admin`, or `auth.role() = 'service_role'`).
- Whenever an `admin` profile is demoted (`OLD.role = 'admin' AND NEW.role <> 'admin'`) or deleted (including `ON DELETE CASCADE` from `auth.users`), the trigger acquires `pg_catalog.pg_advisory_xact_lock(728391045)` before counting remaining admins. This serializes concurrent requests so two admins cannot both pass a stale count check and leave zero administrators.

---

## 5. Edge Function Security (`supabase/functions/manage-users/index.ts`)
- Deployed with `verify_jwt = true` in `supabase/config.toml`.
- Resolves `SUPABASE_URL` and the `default` key from `SUPABASE_PUBLISHABLE_KEYS` (with controlled fallback to legacy `SUPABASE_ANON_KEY`) to instantiate a caller-scoped client that verifies the JWT via `callerClient.auth.getUser()` and checks `profiles.role === 'admin'` under RLS.
- Resolves the `default` key from `SUPABASE_SECRET_KEYS` (with controlled fallback to legacy `SUPABASE_SERVICE_ROLE_KEY`) and instantiates the privileged admin client only after caller JWT and DB admin verification succeed.
- Prevents self-demotion, self-deletion, and orphan Auth users (deletes Auth user if profile update fails during `create`).
- Privileged secret keys are read strictly via `Deno.env.get(...)` inside the Edge Function, never logged, and never exposed in `VITE_*` or frontend `src/` files.
