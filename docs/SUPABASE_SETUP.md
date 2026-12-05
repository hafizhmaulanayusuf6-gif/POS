# ZieMarket: Supabase Setup, Bootstrap & Testing Guide

## 1. Prerequisites
To run and test the Supabase backend locally, install:
1. **Docker Desktop** (or compatible container runtime)
2. **Supabase CLI** (`npm install -g supabase` or Scoop/Winget on Windows)
3. **PostgreSQL CLI (`psql`)** (optional, for running SQL assertion files directly)

> **Environment Note (Phase 2 Execution):** During Phase 2 authoring, `supabase` CLI, `docker`, `psql`, and `deno` were not installed on the local machine. All migrations, Edge Function code, bootstrap SQL, and database tests have been authored and statically audited, and must be executed against a local Supabase stack before Phase 3 production integration.

---

## 2. Environment Variables

### Frontend (`.env` in project root, browser-safe ONLY)
Copy `.env.example` to `.env`:
```env
VITE_SUPABASE_URL=http://127.0.0.1:54321
VITE_SUPABASE_ANON_KEY=<local-or-project-anon-key>
VITE_APP_NAME=ZieMarket
VITE_APP_TIMEZONE=Asia/Jakarta
```
- **NEVER** place `SUPABASE_SERVICE_ROLE_KEY` in `.env` or any `VITE_*` variable.
- `src/lib/env.ts` validates these values safely and keeps Phase 1 preview mode working when placeholders remain.

### Edge Functions (Server-side ONLY)
Supabase Edge Runtime provides:
- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEYS` (JSON object keyed by API key name; `manage-users` prefers the `default` entry with controlled fallback to legacy `SUPABASE_ANON_KEY`)
- `SUPABASE_SECRET_KEYS` (JSON object keyed by API key name; `manage-users` prefers the `default` entry with controlled fallback to legacy `SUPABASE_SERVICE_ROLE_KEY`)

Never log or commit real values or secrets into version control.

---

## 3. Local Development Workflow (Local Only)

> **Safety Rule:** Never run `supabase db reset --linked`, `supabase db reset --remote`, or `supabase db push` unless explicitly authorizing a remote deployment.

1. Start the local Supabase stack (PostgreSQL, Auth, Storage, Studio, Edge Runtime):
   ```bash
   supabase start
   ```
2. Apply all migrations cleanly and load `supabase/seed.sql` into the **local** database:
   ```bash
   supabase db reset
   ```
3. Serve the `manage-users` Edge Function locally (JWT verification enabled):
   ```bash
   supabase functions serve manage-users
   ```
4. Regenerate official TypeScript database types from the validated local schema (replaces the provisional Phase 2 file):
   ```bash
   supabase gen types typescript --local > src/types/database.types.ts
   ```

---

## 4. Initial Admin Bootstrap Procedure
Public registration is disabled (`enable_signup = false`), and the `on_auth_user_created` trigger assigns `'kasir'` to every new account while ignoring any `user_metadata.role`.

To provision the first `admin` securely in a fresh local or production environment:
1. Open **Supabase Studio** (local: `http://127.0.0.1:54323`, or your hosted Supabase Dashboard).
2. Navigate to **Authentication -> Users -> Add user -> Create new user**.
3. Enter the first administrator's email and strong password (min 8 characters), and set user metadata `{"name": "Nama Admin"}`.
4. Confirm that `public.profiles` automatically created a row for this user with `role = 'kasir'`.
5. Copy the verified user UUID from `auth.users`.
6. Open `supabase/bootstrap/promote_first_admin.sql`, replace `<REPLACE_WITH_VERIFIED_AUTH_USER_UUID>` with the copied UUID, and execute it once in the **SQL Editor** (`postgres` / `service_role` context).
7. Verify the output query shows exactly your intended administrator with `role = 'admin'`.
8. Never commit the edited UUID back into git.

---

## 5. Running Database & Security Tests (Local Supabase)
Once `supabase start` and `supabase db reset` succeed, run the transactional SQL test suites against your local Postgres URL (typically `postgresql://postgres:postgres@127.0.0.1:54322/postgres`):

```bash
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/database/schema.test.sql
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/database/profiles.test.sql
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/database/rls.test.sql
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/database/checkout.test.sql
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/database/inventory_and_storage.test.sql
```

### Concurrent Last-Stock Race Test (Two Cashiers)
Create two local `kasir` test accounts and a product with `stock = 1`, export the environment variables documented at the top of `supabase/tests/database/checkout_concurrency.mjs`, and run:
```bash
node supabase/tests/database/checkout_concurrency.mjs
```
Expected result: exactly 1 checkout succeeds, 1 fails cleanly with insufficient stock, and final product stock equals `0`.

### Frontend Calling Contracts (Ready for Phase 3)
- **Checkout**: `createSale(input)` in `src/services/checkoutService.ts` -> calls `supabase.rpc('create_sale', ...)`
- **Stock Restock/Adjustment**: `adjustProductStock(input)` in `src/services/stockService.ts` -> calls `supabase.rpc('adjust_product_stock', ...)`
- **Admin User Management**: `invokeManageUsers(payload)` in `src/services/userManagementService.ts` -> calls `supabase.functions.invoke('manage-users', { body })`
- **Product Images**: `uploadProductImage()`, `removeProductImage()`, `getProductImagePublicUrl()` in `src/services/storageService.ts`

---

## 6. Manual Supabase Configuration Checklist (Hosted Project)
Before deploying to a hosted Supabase project, the project owner must manually:
1. Create a Supabase project (Singapore `ap-southeast-1` region recommended for Indonesia).
2. In **Authentication -> Providers -> Email**: disable **Allow new users to sign up** (`enable_signup = false`) and set minimum password length to `8`.
3. In **Authentication -> URL Configuration**: set Site URL and Redirect URLs for your Vercel or Cloudflare Pages domain.
4. Apply the ordered migrations from `supabase/migrations/` to the target database.
5. Deploy the Edge Function: `supabase functions deploy manage-users` (keep JWT verification enabled).
6. Run the one-time initial admin bootstrap (`supabase/bootstrap/promote_first_admin.sql`).
7. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel / Cloudflare Pages environment variables.
8. Verify plan limits: Supabase Free Tier pauses inactive projects after 7 days; upgrade to Supabase Pro for live commercial retail POS usage.
