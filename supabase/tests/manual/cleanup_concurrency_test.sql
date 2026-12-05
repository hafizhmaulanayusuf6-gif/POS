-- Targeted Manual Cleanup for Cloud Concurrency Test Artifacts (ZieMarket)
-- Target: Supabase SQL Editor (default role: postgres) on ziemarket-dev (pjqqnjducyfqftimlxxd)
--
-- Why manual SQL cleanup is required after checkout_concurrency.mjs:
--   Client roles (even admin) cannot DELETE public.orders or public.inventory_movements,
--   and foreign keys use ON DELETE RESTRICT on products and profiles to protect audit logs.
--   Therefore, the 1 winning test order, its inventory movement, test product, test category,
--   and winning temporary Kasir account are removed here in one guarded transaction.
--
-- Instructions:
--   1. Copy the 5 values printed under [MANUAL CLEANUP DIPERLUKAN] by checkout_concurrency.mjs.
--   2. Paste them into the DECLARE block below.
--   3. Run this script once in Supabase SQL Editor.
--   Every row is verified against BOTH its exact ID and unique run-tag marker before deletion.
--   Any mismatch or any attempt to touch an admin account aborts and rolls back completely.

BEGIN;

DO $$
DECLARE
  -- REPLACE THESE 5 VALUES WITH THE EXACT OUTPUT FROM checkout_concurrency.mjs
  v_run_tag          TEXT   := '20261205093141-837fda';
  v_order_id         BIGINT := 1;
  v_product_id       BIGINT := 1;
  v_category_id      BIGINT := 1;
  v_winning_kasir_id UUID   := '0df3a321-abe4-4dda-9451-d2a8481b27fd'::UUID;

  v_expected_cat_name  TEXT;
  v_expected_prod_name TEXT;
  v_expected_email_pat TEXT;
  v_profile_role       TEXT;
  v_profile_email      TEXT;
  v_cat_name           TEXT;
  v_prod_name          TEXT;
  v_prod_cat_id        BIGINT;
  v_order_cashier_id   UUID;
  v_foreign_items      INTEGER;
  v_admin_count        BIGINT;
  v_del_movs           INTEGER := 0;
  v_del_orders         INTEGER := 0;
  v_del_prods          INTEGER := 0;
  v_del_cats           INTEGER := 0;
  v_del_users          INTEGER := 0;
BEGIN
  -- 1. Guard against unedited placeholders.
  IF v_run_tag IS NULL
     OR v_run_tag = ''
     OR v_run_tag = 'REPLACE_WITH_RUN_TAG'
     OR v_order_id IS NULL
     OR v_product_id IS NULL
     OR v_category_id IS NULL
     OR v_winning_kasir_id IS NULL THEN
    RAISE EXCEPTION 'Isi kelima parameter (v_run_tag, v_order_id, v_product_id, v_category_id, v_winning_kasir_id) dari output checkout_concurrency.mjs terlebih dahulu.';
  END IF;

  v_expected_cat_name  := '__concurrency_cat_' || v_run_tag || '__';
  v_expected_prod_name := '__concurrency_prod_' || v_run_tag || '__';
  v_expected_email_pat := 'ziemarket-concurrency-' || v_run_tag || '-%@example.com';

  -- 2. Verify temporary Kasir identity and explicitly block any admin deletion.
  SELECT role, email
  INTO v_profile_role, v_profile_email
  FROM public.profiles
  WHERE id = v_winning_kasir_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil kasir uji (%) tidak ditemukan. Tidak ada data yang dihapus.', v_winning_kasir_id;
  END IF;

  IF v_profile_role <> 'kasir' THEN
    RAISE EXCEPTION 'ABORT: Akun % memiliki role %, bukan kasir uji. Penghapusan dibatalkan.', v_winning_kasir_id, v_profile_role;
  END IF;

  IF v_profile_email NOT LIKE v_expected_email_pat THEN
    RAISE EXCEPTION 'ABORT: Email akun (%) tidak cocok dengan pola run tag (%). Penghapusan dibatalkan.', v_profile_email, v_expected_email_pat;
  END IF;

  -- 3. Verify category and product markers match the exact run tag.
  SELECT name INTO v_cat_name FROM public.categories WHERE id = v_category_id;
  IF NOT FOUND OR v_cat_name <> v_expected_cat_name THEN
    RAISE EXCEPTION 'ABORT: Kategori #% tidak cocok dengan marker %.', v_category_id, v_expected_cat_name;
  END IF;

  SELECT name, category_id INTO v_prod_name, v_prod_cat_id FROM public.products WHERE id = v_product_id;
  IF NOT FOUND OR v_prod_name <> v_expected_prod_name OR v_prod_cat_id <> v_category_id THEN
    RAISE EXCEPTION 'ABORT: Produk #% tidak cocok dengan marker % atau kategori #%.', v_product_id, v_expected_prod_name, v_category_id;
  END IF;

  -- 4. Verify the target order belongs strictly to the test Kasir and test product.
  SELECT cashier_id INTO v_order_cashier_id FROM public.orders WHERE id = v_order_id;
  IF NOT FOUND OR v_order_cashier_id <> v_winning_kasir_id THEN
    RAISE EXCEPTION 'ABORT: Order #% tidak cocok dengan kasir uji %.', v_order_id, v_winning_kasir_id;
  END IF;

  SELECT count(*)
  INTO v_foreign_items
  FROM public.order_items
  WHERE order_id = v_order_id
    AND product_id <> v_product_id;

  IF v_foreign_items > 0 THEN
    RAISE EXCEPTION 'ABORT: Order #% berisi produk lain di luar produk uji #%.', v_order_id, v_product_id;
  END IF;

  -- 5. Delete strictly verified artifacts in FK-safe order.
  -- inventory_movements MUST be deleted before orders (chk_inventory_movements_semantics + ON DELETE SET NULL).
  DELETE FROM public.inventory_movements
  WHERE related_order_id = v_order_id
    AND product_id = v_product_id
    AND user_id = v_winning_kasir_id;
  GET DIAGNOSTICS v_del_movs = ROW_COUNT;

  -- Deleting orders cascades public.order_items automatically.
  DELETE FROM public.orders
  WHERE id = v_order_id
    AND cashier_id = v_winning_kasir_id;
  GET DIAGNOSTICS v_del_orders = ROW_COUNT;

  DELETE FROM public.products
  WHERE id = v_product_id
    AND name = v_expected_prod_name;
  GET DIAGNOSTICS v_del_prods = ROW_COUNT;

  DELETE FROM public.categories
  WHERE id = v_category_id
    AND name = v_expected_cat_name;
  GET DIAGNOSTICS v_del_cats = ROW_COUNT;

  -- Deleting auth.users cascades public.profiles (already verified role='kasir').
  DELETE FROM auth.users
  WHERE id = v_winning_kasir_id
    AND email LIKE v_expected_email_pat;
  GET DIAGNOSTICS v_del_users = ROW_COUNT;

  -- 6. Final sanity assertion: primary admin(s) remain untouched.
  SELECT count(*) INTO v_admin_count FROM public.profiles WHERE role = 'admin';
  IF v_admin_count < 1 THEN
    RAISE EXCEPTION 'ABORT: Jumlah akun admin tidak valid (%). Transaksi dibatalkan.', v_admin_count;
  END IF;

  RAISE NOTICE 'CLEANUP OK (tag=%): movements=%, orders=%, products=%, categories=%, auth_users=% | admin_aktif=%',
    v_run_tag, v_del_movs, v_del_orders, v_del_prods, v_del_cats, v_del_users, v_admin_count;
END;
$$;

COMMIT;
