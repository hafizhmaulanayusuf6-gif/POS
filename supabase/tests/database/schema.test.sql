-- Schema & Integrity Assertions for ZieMarket
-- Run against local Supabase Postgres: psql "$LOCAL_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/database/schema.test.sql

BEGIN;

DO $$
DECLARE
  v_missing_tables TEXT[];
  v_bad_money_cols TEXT[];
  v_rls_disabled TEXT[];
BEGIN
  -- 1. All 7 core tables must exist in public schema.
  SELECT array_agg(req.tbl)
  INTO v_missing_tables
  FROM (
    VALUES
      ('profiles'),
      ('categories'),
      ('products'),
      ('members'),
      ('orders'),
      ('order_items'),
      ('inventory_movements')
  ) AS req(tbl)
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.tables t
    WHERE t.table_schema = 'public'
      AND t.table_name = req.tbl
  );

  IF v_missing_tables IS NOT NULL THEN
    RAISE EXCEPTION 'Missing tables: %', v_missing_tables;
  END IF;

  -- 2. All currency columns must be BIGINT (no floating point currency).
  SELECT array_agg(c.table_name || '.' || c.column_name || '=' || c.data_type)
  INTO v_bad_money_cols
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND (
      (c.table_name = 'products' AND c.column_name = 'price')
      OR (c.table_name = 'orders' AND c.column_name IN ('total', 'paid_amount'))
      OR (c.table_name = 'order_items' AND c.column_name IN ('price', 'subtotal'))
    )
    AND c.data_type <> 'bigint';

  IF v_bad_money_cols IS NOT NULL THEN
    RAISE EXCEPTION 'Currency columns not BIGINT: %', v_bad_money_cols;
  END IF;

  -- 3. RLS must be enabled on all 7 tables.
  SELECT array_agg(c.relname)
  INTO v_rls_disabled
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname IN (
      'profiles', 'categories', 'products', 'members',
      'orders', 'order_items', 'inventory_movements'
    )
    AND NOT c.relrowsecurity;

  IF v_rls_disabled IS NOT NULL THEN
    RAISE EXCEPTION 'RLS disabled on tables: %', v_rls_disabled;
  END IF;

  -- 4. Verify required indexes exist.
  IF to_regclass('public.idx_categories_name_lower') IS NULL
     OR to_regclass('public.idx_members_email_lower') IS NULL
     OR to_regclass('public.idx_orders_created_at_id_desc') IS NULL
     OR to_regclass('public.idx_inventory_movements_product_created') IS NULL THEN
    RAISE EXCEPTION 'One or more required indexes are missing.';
  END IF;

  -- 5. Verify check constraints reject invalid price and stock.
  INSERT INTO public.categories (name) VALUES ('__test_schema_cat__');

  BEGIN
    INSERT INTO public.products (name, description, category_id, price, stock)
    VALUES (
      'Invalid Price Product',
      'desc',
      (SELECT id FROM public.categories WHERE name = '__test_schema_cat__'),
      -100,
      5
    );
    RAISE EXCEPTION 'Negative price should have failed CHECK constraint.';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.products (name, description, category_id, price, stock)
    VALUES (
      'Invalid Stock Product',
      'desc',
      (SELECT id FROM public.categories WHERE name = '__test_schema_cat__'),
      1000,
      -1
    );
    RAISE EXCEPTION 'Negative stock should have failed CHECK constraint.';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  RAISE NOTICE 'PASS: schema.test.sql (all tables, BIGINT money columns, RLS flags, indexes, and constraints verified)';
END;
$$;

ROLLBACK;
