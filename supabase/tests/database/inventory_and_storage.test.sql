-- Inventory Adjustment RPC and Supabase Storage Configuration / Policy Inspection Tests
-- Safe for Supabase Cloud SQL Editor (ziemarket-dev) and local PostgreSQL.
-- Note: Direct SQL INSERT/DELETE against storage.objects is intentionally avoided because
-- Supabase Cloud enforces storage.protect_delete. End-to-end HTTP Storage upload, MIME,
-- size-limit, Kasir rejection, and delete checks run via scripts/integration/verify-storage.mjs.

BEGIN;

DO $$
DECLARE
  v_admin_id UUID := gen_random_uuid();
  v_kasir_id UUID := gen_random_uuid();
  v_tag TEXT := substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 10);
  v_cat_id BIGINT;
  v_prod_id BIGINT;
  v_bucket RECORD;
  v_pol RECORD;
  v_res JSONB;
  v_stock INTEGER;
  v_mov_count INTEGER;
  v_restock_delta INTEGER;
  v_adjust_delta INTEGER;
BEGIN
  INSERT INTO auth.users (id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  VALUES
    (v_admin_id, 'authenticated', 'authenticated', 'inv-admin-' || v_tag || '@example.com', '{"name":"Inv Admin"}'::JSONB, now(), now()),
    (v_kasir_id, 'authenticated', 'authenticated', 'inv-kasir-' || v_tag || '@example.com', '{"name":"Inv Kasir"}'::JSONB, now(), now());

  UPDATE public.profiles SET role = 'admin' WHERE id = v_admin_id;

  INSERT INTO public.categories (name)
  VALUES ('__inv_cat_' || v_tag || '__')
  RETURNING id INTO v_cat_id;

  INSERT INTO public.products (name, description, category_id, price, stock)
  VALUES ('__inv_prod_' || v_tag || '__', 'desc', v_cat_id, 10000, 5)
  RETURNING id INTO v_prod_id;

  -- 1. Verify product-images Storage bucket configuration (read-only metadata check).
  SELECT id, public, file_size_limit, allowed_mime_types
  INTO v_bucket
  FROM storage.buckets
  WHERE id = 'product-images';

  IF NOT FOUND
     OR v_bucket.public <> TRUE
     OR v_bucket.file_size_limit <> 2097152
     OR NOT ('image/jpeg' = ANY(v_bucket.allowed_mime_types))
     OR NOT ('image/png' = ANY(v_bucket.allowed_mime_types))
     OR NOT ('image/webp' = ANY(v_bucket.allowed_mime_types)) THEN
    RAISE EXCEPTION 'Storage bucket product-images configuration mismatch.';
  END IF;

  -- 2. Verify storage.objects RLS policies via read-only pg_policies inspection.
  SELECT cmd, roles, qual, with_check
  INTO v_pol
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname = 'product_images_public_select';
  IF NOT FOUND
     OR v_pol.cmd <> 'SELECT'
     OR NOT ('anon' = ANY(v_pol.roles))
     OR NOT ('authenticated' = ANY(v_pol.roles))
     OR COALESCE(v_pol.qual, '') NOT ILIKE '%product-images%' THEN
    RAISE EXCEPTION 'Missing or misconfigured storage policy: product_images_public_select.';
  END IF;

  SELECT cmd, roles, qual, with_check
  INTO v_pol
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname = 'product_images_admin_insert';
  IF NOT FOUND
     OR v_pol.cmd <> 'INSERT'
     OR NOT ('authenticated' = ANY(v_pol.roles))
     OR COALESCE(v_pol.with_check, '') NOT ILIKE '%product-images%'
     OR COALESCE(v_pol.with_check, '') NOT ILIKE '%is_admin%' THEN
    RAISE EXCEPTION 'Missing or misconfigured storage policy: product_images_admin_insert.';
  END IF;

  SELECT cmd, roles, qual, with_check
  INTO v_pol
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname = 'product_images_admin_update';
  IF NOT FOUND
     OR v_pol.cmd <> 'UPDATE'
     OR NOT ('authenticated' = ANY(v_pol.roles))
     OR COALESCE(v_pol.qual, '') NOT ILIKE '%product-images%'
     OR COALESCE(v_pol.qual, '') NOT ILIKE '%is_admin%'
     OR COALESCE(v_pol.with_check, '') NOT ILIKE '%product-images%'
     OR COALESCE(v_pol.with_check, '') NOT ILIKE '%is_admin%' THEN
    RAISE EXCEPTION 'Missing or misconfigured storage policy: product_images_admin_update.';
  END IF;

  SELECT cmd, roles, qual, with_check
  INTO v_pol
  FROM pg_policies
  WHERE schemaname = 'storage'
    AND tablename = 'objects'
    AND policyname = 'product_images_admin_delete';
  IF NOT FOUND
     OR v_pol.cmd <> 'DELETE'
     OR NOT ('authenticated' = ANY(v_pol.roles))
     OR COALESCE(v_pol.qual, '') NOT ILIKE '%product-images%'
     OR COALESCE(v_pol.qual, '') NOT ILIKE '%is_admin%' THEN
    RAISE EXCEPTION 'Missing or misconfigured storage policy: product_images_admin_delete.';
  END IF;

  -- 3. Kasir CANNOT call adjust_product_stock().
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_kasir_id::TEXT, 'role', 'authenticated')::TEXT, TRUE);
  SET LOCAL ROLE authenticated;

  BEGIN
    PERFORM public.adjust_product_stock(v_prod_id, 10, 'restock', 'Kasir unauthorized');
    RAISE EXCEPTION 'Kasir must not be allowed to adjust stock.';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  RESET ROLE;

  -- 4. Admin CAN restock and adjust stock, and invalid/negative deltas fail cleanly.
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_admin_id::TEXT, 'role', 'authenticated')::TEXT, TRUE);
  SET LOCAL ROLE authenticated;

  v_res := public.adjust_product_stock(v_prod_id, 10, 'restock', 'Restok supplier');
  IF (v_res ->> 'new_stock')::INTEGER <> 15 THEN
    RAISE EXCEPTION 'Expected stock 15 after restock, got %', v_res;
  END IF;

  v_res := public.adjust_product_stock(v_prod_id, -3, 'adjustment', 'Barang rusak');
  IF (v_res ->> 'new_stock')::INTEGER <> 12 THEN
    RAISE EXCEPTION 'Expected stock 12 after adjustment, got %', v_res;
  END IF;

  BEGIN
    PERFORM public.adjust_product_stock(v_prod_id, -50, 'adjustment', 'Over-deduct');
    RAISE EXCEPTION 'Negative resulting stock must fail.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  BEGIN
    PERFORM public.adjust_product_stock(v_prod_id, -1, 'restock', 'Negative restock');
    RAISE EXCEPTION 'Negative restock must fail.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  BEGIN
    PERFORM public.adjust_product_stock(v_prod_id, 0, 'adjustment', 'Zero adjustment');
    RAISE EXCEPTION 'Zero stock adjustment must fail.';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;

  RESET ROLE;

  -- 5. Verify final product stock and inventory_movements audit ledger rows.
  SELECT stock INTO v_stock FROM public.products WHERE id = v_prod_id;
  IF v_stock <> 12 THEN
    RAISE EXCEPTION 'Final product stock mismatch: %', v_stock;
  END IF;

  SELECT count(*)
  INTO v_mov_count
  FROM public.inventory_movements
  WHERE product_id = v_prod_id
    AND user_id = v_admin_id
    AND related_order_id IS NULL;

  IF v_mov_count <> 2 THEN
    RAISE EXCEPTION 'Expected 2 inventory_movements rows for test product, got %', v_mov_count;
  END IF;

  SELECT quantity_change
  INTO v_restock_delta
  FROM public.inventory_movements
  WHERE product_id = v_prod_id
    AND movement_type = 'restock';

  SELECT quantity_change
  INTO v_adjust_delta
  FROM public.inventory_movements
  WHERE product_id = v_prod_id
    AND movement_type = 'adjustment';

  IF v_restock_delta <> 10 OR v_adjust_delta <> -3 THEN
    RAISE EXCEPTION 'Unexpected inventory_movements deltas: restock=%, adjustment=%', v_restock_delta, v_adjust_delta;
  END IF;

  RAISE NOTICE 'PASS: inventory_and_storage.test.sql (adjust_product_stock RPC, inventory ledger, bucket config, and storage pg_policies verified)';
END;
$$;

ROLLBACK;
