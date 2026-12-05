-- Role Matrix RLS Verification (Admin vs Kasir vs Anonymous)
-- Safe for Supabase Cloud SQL Editor (ziemarket-dev) and local PostgreSQL.
-- Uses isolated gen_random_uuid() test fixtures inside BEGIN ... ROLLBACK.

BEGIN;

DO $$
DECLARE
  v_admin_id UUID := gen_random_uuid();
  v_kasir_id UUID := gen_random_uuid();
  v_tag TEXT := substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 10);
  v_cat_id BIGINT;
  v_prod_id BIGINT;
  v_active_member_id BIGINT;
  v_inactive_member_id BIGINT;
  v_order_id BIGINT;
  v_order_item_id BIGINT;
  v_mov_id BIGINT;
  v_admin_cat_id BIGINT;
  v_admin_prod_id BIGINT;
  v_admin_member_id BIGINT;
  v_invoice TEXT;
  v_count INTEGER;
BEGIN
  -- Seed isolated test users and domain records as privileged owner.
  INSERT INTO auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  VALUES
    (v_admin_id, 'authenticated', 'authenticated', 'rls-admin-' || v_tag || '@example.com', '{"name":"RLS Admin"}'::JSONB, now(), now()),
    (v_kasir_id, 'authenticated', 'authenticated', 'rls-kasir-' || v_tag || '@example.com', '{"name":"RLS Kasir"}'::JSONB, now(), now());

  UPDATE public.profiles SET role = 'admin' WHERE id = v_admin_id;

  INSERT INTO public.categories (name)
  VALUES ('__rls_cat_' || v_tag || '__')
  RETURNING id INTO v_cat_id;

  INSERT INTO public.products (name, description, category_id, price, stock)
  VALUES ('__rls_prod_' || v_tag || '__', 'Produk uji RLS', v_cat_id, 15000, 10)
  RETURNING id INTO v_prod_id;

  INSERT INTO public.members (name, address, phone, email, status)
  VALUES ('Member Aktif RLS', 'Jl. Uji 1', '0811111111', 'aktif-rls-' || v_tag || '@example.com', 'aktif')
  RETURNING id INTO v_active_member_id;

  INSERT INTO public.members (name, address, phone, email, status)
  VALUES ('Member Nonaktif RLS', 'Jl. Uji 2', '0822222222', 'nonaktif-rls-' || v_tag || '@example.com', 'nonaktif')
  RETURNING id INTO v_inactive_member_id;

  v_invoice := 'INV-20990101-' || lpad((floor(random() * 89999999 + 10000000))::BIGINT::TEXT, 8, '0');

  INSERT INTO public.orders (
    invoice_number,
    member_id,
    cashier_id,
    total,
    paid_amount,
    idempotency_key,
    request_fingerprint
  )
  VALUES (
    v_invoice,
    v_active_member_id,
    v_kasir_id,
    15000,
    20000,
    gen_random_uuid(),
    repeat('c', 64)
  )
  RETURNING id INTO v_order_id;

  INSERT INTO public.order_items (
    order_id,
    product_id,
    product_name,
    price,
    quantity,
    subtotal
  )
  VALUES (
    v_order_id,
    v_prod_id,
    '__rls_prod_' || v_tag || '__',
    15000,
    1,
    15000
  )
  RETURNING id INTO v_order_item_id;

  INSERT INTO public.inventory_movements (
    product_id,
    quantity_change,
    movement_type,
    reason,
    related_order_id,
    user_id
  )
  VALUES (
    v_prod_id,
    -1,
    'sale',
    'Penjualan uji RLS',
    v_order_id,
    v_kasir_id
  )
  RETURNING id INTO v_mov_id;

  -- ===================== ANONYMOUS TESTS =====================
  PERFORM set_config('request.jwt.claims', '{}', TRUE);
  SET LOCAL ROLE anon;

  BEGIN
    PERFORM * FROM public.profiles;
    RAISE EXCEPTION 'Anonymous read on profiles must be denied.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.categories;
    RAISE EXCEPTION 'Anonymous read on categories must be denied.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.products;
    RAISE EXCEPTION 'Anonymous read on products must be denied.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.members;
    RAISE EXCEPTION 'Anonymous read on members must be denied.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.orders;
    RAISE EXCEPTION 'Anonymous read on orders must be denied.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.order_items;
    RAISE EXCEPTION 'Anonymous read on order_items must be denied.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM * FROM public.inventory_movements;
    RAISE EXCEPTION 'Anonymous read on inventory_movements must be denied.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  RESET ROLE;

  -- ===================== KASIR TESTS =====================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_kasir_id::TEXT, 'role', 'authenticated')::TEXT, TRUE);
  SET LOCAL ROLE authenticated;

  -- Kasir CAN read products, categories, own profile, and ONLY active members.
  SELECT count(*) INTO v_count FROM public.products WHERE id = v_prod_id;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Kasir must be able to read products.'; END IF;

  SELECT count(*) INTO v_count FROM public.categories WHERE id = v_cat_id;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Kasir must be able to read categories.'; END IF;

  SELECT count(*) INTO v_count FROM public.profiles WHERE id = v_kasir_id;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Kasir must be able to read own profile.'; END IF;

  SELECT count(*) INTO v_count FROM public.members WHERE id IN (v_active_member_id, v_inactive_member_id);
  IF v_count <> 1 THEN RAISE EXCEPTION 'Kasir must only see active members, saw %', v_count; END IF;

  -- Kasir CANNOT read admin profile or transaction/inventory tables.
  SELECT count(*) INTO v_count FROM public.profiles WHERE id = v_admin_id;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Kasir must not read other users profiles.'; END IF;

  SELECT count(*) INTO v_count FROM public.orders WHERE id = v_order_id;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Kasir must not browse orders table.'; END IF;

  SELECT count(*) INTO v_count FROM public.order_items WHERE id = v_order_item_id;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Kasir must not browse order_items table.'; END IF;

  SELECT count(*) INTO v_count FROM public.inventory_movements WHERE id = v_mov_id;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Kasir must not read inventory_movements table.'; END IF;

  -- Kasir CANNOT INSERT/UPDATE/DELETE categories.
  BEGIN
    INSERT INTO public.categories (name) VALUES ('__kasir_illegal_cat_' || v_tag || '__');
    RAISE EXCEPTION 'Kasir insert category must fail.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  UPDATE public.categories SET name = '__kasir_mutated_cat__' WHERE id = v_cat_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Kasir must not be able to update categories.'; END IF;

  DELETE FROM public.categories WHERE id = v_cat_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Kasir must not be able to delete categories.'; END IF;

  -- Kasir CANNOT INSERT/UPDATE/DELETE products.
  BEGIN
    INSERT INTO public.products (name, description, category_id, price, stock)
    VALUES ('__kasir_illegal_prod_' || v_tag || '__', 'desc', v_cat_id, 1000, 1);
    RAISE EXCEPTION 'Kasir insert product must fail.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  UPDATE public.products SET stock = 999 WHERE id = v_prod_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Kasir must not be able to update products.'; END IF;

  DELETE FROM public.products WHERE id = v_prod_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Kasir must not be able to delete products.'; END IF;

  -- Kasir CANNOT INSERT/UPDATE/DELETE members.
  BEGIN
    INSERT INTO public.members (name, address, phone, email, status)
    VALUES ('Kasir Illegal Member', 'Jl. Illegal', '0833333333', 'illegal-' || v_tag || '@example.com', 'aktif');
    RAISE EXCEPTION 'Kasir insert member must fail.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  UPDATE public.members SET name = 'Mutated Member' WHERE id = v_active_member_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Kasir must not be able to update members.'; END IF;

  DELETE FROM public.members WHERE id = v_active_member_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'Kasir must not be able to delete members.'; END IF;

  -- Kasir CANNOT insert orders, order_items, or inventory_movements directly.
  BEGIN
    INSERT INTO public.orders (invoice_number, cashier_id, total, paid_amount, idempotency_key, request_fingerprint)
    VALUES ('INV-20991204-99999', v_kasir_id, 1000, 1000, gen_random_uuid(), repeat('a', 64));
    RAISE EXCEPTION 'Kasir direct order insert must fail.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    INSERT INTO public.order_items (order_id, product_id, product_name, price, quantity, subtotal)
    VALUES (v_order_id, v_prod_id, 'Illegal Item', 1000, 1, 1000);
    RAISE EXCEPTION 'Kasir direct order_items insert must fail.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    INSERT INTO public.inventory_movements (product_id, quantity_change, movement_type, reason, related_order_id, user_id)
    VALUES (v_prod_id, 5, 'restock', 'Kasir illegal restock', NULL, v_kasir_id);
    RAISE EXCEPTION 'Kasir direct inventory_movements insert must fail.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  RESET ROLE;

  -- ===================== ADMIN TESTS =====================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin_id::TEXT, 'role', 'authenticated')::TEXT, TRUE);
  SET LOCAL ROLE authenticated;

  -- Admin CAN read active and inactive members, all profiles, orders, order_items, and inventory_movements.
  SELECT count(*) INTO v_count FROM public.members WHERE id IN (v_active_member_id, v_inactive_member_id);
  IF v_count <> 2 THEN RAISE EXCEPTION 'Admin must see active and inactive members.'; END IF;

  SELECT count(*) INTO v_count FROM public.profiles WHERE id IN (v_admin_id, v_kasir_id);
  IF v_count <> 2 THEN RAISE EXCEPTION 'Admin must read all profiles.'; END IF;

  SELECT count(*) INTO v_count FROM public.orders WHERE id = v_order_id;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Admin must be able to read orders.'; END IF;

  SELECT count(*) INTO v_count FROM public.order_items WHERE id = v_order_item_id;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Admin must be able to read order_items.'; END IF;

  SELECT count(*) INTO v_count FROM public.inventory_movements WHERE id = v_mov_id;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Admin must be able to read inventory_movements.'; END IF;

  -- Admin CAN INSERT, UPDATE, and DELETE master data (categories, products, members).
  INSERT INTO public.categories (name)
  VALUES ('__rls_admin_cat_' || v_tag || '__')
  RETURNING id INTO v_admin_cat_id;

  UPDATE public.categories SET name = '__rls_admin_cat_upd_' || v_tag || '__' WHERE id = v_admin_cat_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Admin must be able to update categories.'; END IF;

  INSERT INTO public.products (name, description, category_id, price, stock)
  VALUES ('__rls_admin_prod_' || v_tag || '__', 'Produk admin', v_admin_cat_id, 20000, 5)
  RETURNING id INTO v_admin_prod_id;

  UPDATE public.products SET price = 22000 WHERE id = v_admin_prod_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Admin must be able to update products.'; END IF;

  DELETE FROM public.products WHERE id = v_admin_prod_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Admin must be able to delete unused products.'; END IF;

  DELETE FROM public.categories WHERE id = v_admin_cat_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Admin must be able to delete unused categories.'; END IF;

  INSERT INTO public.members (name, address, phone, email, status)
  VALUES ('Admin Test Member', 'Jl. Admin', '0844444444', 'admin-member-' || v_tag || '@example.com', 'aktif')
  RETURNING id INTO v_admin_member_id;

  UPDATE public.members SET status = 'nonaktif' WHERE id = v_admin_member_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Admin must be able to update members.'; END IF;

  DELETE FROM public.members WHERE id = v_admin_member_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 1 THEN RAISE EXCEPTION 'Admin must be able to delete unused members.'; END IF;

  -- Admin STILL CANNOT insert orders, order_items, or inventory_movements directly.
  BEGIN
    INSERT INTO public.orders (invoice_number, cashier_id, total, paid_amount, idempotency_key, request_fingerprint)
    VALUES ('INV-20991204-99998', v_admin_id, 1000, 1000, gen_random_uuid(), repeat('b', 64));
    RAISE EXCEPTION 'Direct order insert must remain revoked even for admin.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    INSERT INTO public.order_items (order_id, product_id, product_name, price, quantity, subtotal)
    VALUES (v_order_id, v_prod_id, 'Admin Illegal Item', 1000, 1, 1000);
    RAISE EXCEPTION 'Direct order_items insert must remain revoked even for admin.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    INSERT INTO public.inventory_movements (product_id, quantity_change, movement_type, reason, related_order_id, user_id)
    VALUES (v_prod_id, 5, 'restock', 'Admin direct restock', NULL, v_admin_id);
    RAISE EXCEPTION 'Direct inventory_movements insert must remain revoked even for admin.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  RESET ROLE;

  RAISE NOTICE 'PASS: rls.test.sql (full Admin, Kasir, and Anonymous permission matrix verified across all 7 tables)';
END;
$$;

ROLLBACK;
