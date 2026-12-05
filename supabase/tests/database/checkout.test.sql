-- Checkout RPC (public.create_sale) Comprehensive Functional & Integrity Tests
-- Run against local Supabase Postgres: psql "$LOCAL_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/database/checkout.test.sql

BEGIN;

DO $$
DECLARE
  v_kasir1 UUID := 'cccc1111-1111-4111-8111-111111111111'::UUID;
  v_kasir2 UUID := 'cccc2222-2222-4222-8222-222222222222'::UUID;
  v_cat_id BIGINT;
  v_prod_a BIGINT;
  v_prod_b BIGINT;
  v_member_active BIGINT;
  v_member_inactive BIGINT;
  v_idem1 UUID := 'dddd1111-1111-4111-8111-111111111111'::UUID;
  v_idem2 UUID := 'dddd2222-2222-4222-8222-222222222222'::UUID;
  v_res1 JSONB;
  v_res_replay JSONB;
  v_res2 JSONB;
  v_stock_a INTEGER;
  v_stock_b INTEGER;
  v_mov_count INTEGER;
  v_item_count INTEGER;
  v_snapshot_name TEXT;
  v_snapshot_price BIGINT;
BEGIN
  -- Setup test fixtures as owner.
  INSERT INTO auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  VALUES
    (v_kasir1, 'authenticated', 'authenticated', 'kasir1.pos@ziemarket.local', '{"name":"Kasir Satu"}'::JSONB, now(), now()),
    (v_kasir2, 'authenticated', 'authenticated', 'kasir2.pos@ziemarket.local', '{"name":"Kasir Dua"}'::JSONB, now(), now());

  INSERT INTO public.categories (name) VALUES ('__pos_cat__') RETURNING id INTO v_cat_id;
  INSERT INTO public.products (name, description, category_id, price, stock)
  VALUES ('Beras Uji 5kg', 'desc', v_cat_id, 75000, 10) RETURNING id INTO v_prod_a;
  INSERT INTO public.products (name, description, category_id, price, stock)
  VALUES ('Gula Uji 1kg', 'desc', v_cat_id, 15000, 5) RETURNING id INTO v_prod_b;

  INSERT INTO public.members (name, address, phone, email, status)
  VALUES ('Member Aktif POS', 'Jl. A', '08123456', 'aktif.pos@ziemarket.local', 'aktif')
  RETURNING id INTO v_member_active;

  INSERT INTO public.members (name, address, phone, email, status)
  VALUES ('Member Nonaktif POS', 'Jl. B', '08123457', 'nonaktif.pos@ziemarket.local', 'nonaktif')
  RETURNING id INTO v_member_inactive;

  -- Act as Kasir 1.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_kasir1::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  -- 1. Empty cart must fail.
  BEGIN
    PERFORM public.create_sale('[]'::JSONB, NULL, 10000, gen_random_uuid());
    RAISE EXCEPTION 'Empty cart should fail.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- 2. Invalid quantity must fail.
  BEGIN
    PERFORM public.create_sale(jsonb_build_array(jsonb_build_object('product_id', v_prod_a, 'quantity', 0)), NULL, 100000, gen_random_uuid());
    RAISE EXCEPTION 'Zero quantity should fail.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- 3. Missing product must fail.
  BEGIN
    PERFORM public.create_sale(jsonb_build_array(jsonb_build_object('product_id', 999999999, 'quantity', 1)), NULL, 100000, gen_random_uuid());
    RAISE EXCEPTION 'Missing product should fail.';
  EXCEPTION WHEN no_data_found THEN NULL;
  END;

  -- 4. Inactive member must fail.
  BEGIN
    PERFORM public.create_sale(jsonb_build_array(jsonb_build_object('product_id', v_prod_a, 'quantity', 1)), v_member_inactive, 100000, gen_random_uuid());
    RAISE EXCEPTION 'Inactive member should fail.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- 5. Insufficient stock must fail and leave stock untouched.
  BEGIN
    PERFORM public.create_sale(jsonb_build_array(jsonb_build_object('product_id', v_prod_b, 'quantity', 99)), NULL, 5000000, gen_random_uuid());
    RAISE EXCEPTION 'Insufficient stock should fail.';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT ILIKE '%Stok Gula Uji 1kg tidak cukup%' THEN RAISE; END IF;
  END;

  -- 6. Insufficient payment must fail (server calculates 2 * 75000 = 150000).
  BEGIN
    PERFORM public.create_sale(jsonb_build_array(jsonb_build_object('product_id', v_prod_a, 'quantity', 2)), NULL, 100000, gen_random_uuid());
    RAISE EXCEPTION 'Insufficient payment should fail.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  -- 7. Duplicate product IDs in cart merge cleanly + active member + exact change.
  -- Cart: prod_a qty 1 + prod_a qty 2 (= 3 * 75000 = 225000) + prod_b qty 2 (= 30000) => total 255000, paid 300000, change 45000.
  v_res1 := public.create_sale(
    jsonb_build_array(
      jsonb_build_object('product_id', v_prod_a, 'quantity', 1),
      jsonb_build_object('product_id', v_prod_b, 'quantity', 2),
      jsonb_build_object('product_id', v_prod_a, 'quantity', 2)
    ),
    v_member_active,
    300000,
    v_idem1
  );

  IF (v_res1 ->> 'total')::BIGINT <> 255000
     OR (v_res1 ->> 'change_amount')::BIGINT <> 45000
     OR (v_res1 ->> 'idempotent_replay')::BOOLEAN <> FALSE
     OR (v_res1 ->> 'invoice_number') !~ '^INV-[0-9]{8}-[0-9]{5,}$' THEN
    RAISE EXCEPTION 'Unexpected create_sale result: %', v_res1;
  END IF;

  -- 8. Identical idempotency replay returns same order_id without deducting stock twice.
  v_res_replay := public.create_sale(
    jsonb_build_array(
      jsonb_build_object('product_id', v_prod_a, 'quantity', 3),
      jsonb_build_object('product_id', v_prod_b, 'quantity', 2)
    ),
    v_member_active,
    300000,
    v_idem1
  );

  IF (v_res_replay ->> 'order_id')::BIGINT <> (v_res1 ->> 'order_id')::BIGINT
     OR (v_res_replay ->> 'idempotent_replay')::BOOLEAN <> TRUE THEN
    RAISE EXCEPTION 'Idempotent replay failed: %', v_res_replay;
  END IF;

  -- 9. Reusing same idempotency_key with DIFFERENT payload must raise unique_violation (23505).
  BEGIN
    PERFORM public.create_sale(
      jsonb_build_array(jsonb_build_object('product_id', v_prod_a, 'quantity', 1)),
      NULL,
      100000,
      v_idem1
    );
    RAISE EXCEPTION 'Conflicting idempotency key reuse should have failed.';
  EXCEPTION WHEN unique_violation THEN NULL;
  END;

  -- 10. Different cashier using the same idempotency_key UUID succeeds (scoped per cashier).
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_kasir2::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  v_res2 := public.create_sale(
    jsonb_build_array(jsonb_build_object('product_id', v_prod_b, 'quantity', 1)),
    NULL,
    20000,
    v_idem1
  );

  IF (v_res2 ->> 'order_id')::BIGINT = (v_res1 ->> 'order_id')::BIGINT THEN
    RAISE EXCEPTION 'Different cashier must create an independent order.';
  END IF;

  -- Verify final stock, order_items merge count, inventory_movements, and snapshot immutability as owner.
  RESET ROLE;

  SELECT stock INTO v_stock_a FROM public.products WHERE id = v_prod_a;
  SELECT stock INTO v_stock_b FROM public.products WHERE id = v_prod_b;
  IF v_stock_a <> 7 OR v_stock_b <> 2 THEN
    RAISE EXCEPTION 'Expected stock_a=7, stock_b=2; got stock_a=%, stock_b=%', v_stock_a, v_stock_b;
  END IF;

  SELECT count(*) INTO v_item_count FROM public.order_items WHERE order_id = (v_res1 ->> 'order_id')::BIGINT;
  IF v_item_count <> 2 THEN
    RAISE EXCEPTION 'Expected duplicate cart lines merged into 2 order_items, got %', v_item_count;
  END IF;

  SELECT count(*) INTO v_mov_count
  FROM public.inventory_movements
  WHERE related_order_id = (v_res1 ->> 'order_id')::BIGINT
    AND movement_type = 'sale'
    AND quantity_change < 0;
  IF v_mov_count <> 2 THEN
    RAISE EXCEPTION 'Expected 2 negative sale inventory_movements, got %', v_mov_count;
  END IF;

  -- Updating product name & price later must NOT alter historical order_items snapshot.
  UPDATE public.products SET name = 'Beras Diubah', price = 99000 WHERE id = v_prod_a;
  SELECT product_name, price INTO v_snapshot_name, v_snapshot_price
  FROM public.order_items
  WHERE order_id = (v_res1 ->> 'order_id')::BIGINT AND product_id = v_prod_a;

  IF v_snapshot_name <> 'Beras Uji 5kg' OR v_snapshot_price <> 75000 THEN
    RAISE EXCEPTION 'Order item snapshot mutated unexpectedly.';
  END IF;

  -- Deleting a sold product or member with orders must be blocked by ON DELETE RESTRICT.
  BEGIN
    DELETE FROM public.products WHERE id = v_prod_a;
    RAISE EXCEPTION 'Deleting sold product should fail.';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  BEGIN
    DELETE FROM public.members WHERE id = v_member_active;
    RAISE EXCEPTION 'Deleting member with orders should fail.';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;

  -- Anonymous caller cannot execute create_sale.
  PERFORM set_config('request.jwt.claims', '{}', true);
  SET LOCAL ROLE anon;
  BEGIN
    PERFORM public.create_sale(jsonb_build_array(jsonb_build_object('product_id', v_prod_a, 'quantity', 1)), NULL, 100000, v_idem2);
    RAISE EXCEPTION 'Anonymous create_sale execution must be denied.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;

  RAISE NOTICE 'PASS: checkout.test.sql (all checkout, idempotency, invoice, snapshot, and rollback assertions verified)';
END;
$$;

ROLLBACK;
