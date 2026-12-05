-- Migration 10: Atomic POS Checkout RPC (create_sale) and Admin Stock Adjustment RPC
--
-- Security rationale for SECURITY DEFINER on create_sale():
-- Authenticated kasir and admin users do NOT hold direct INSERT/UPDATE privileges on
-- orders, order_items, or inventory_movements, and kasir cannot UPDATE products.stock.
-- Executing create_sale() as SECURITY DEFINER with SET search_path = '' establishes a
-- single controlled, atomic, row-locked checkout boundary that derives cashier identity,
-- prices, totals, stock validation, and invoice numbers strictly inside PostgreSQL.

CREATE OR REPLACE FUNCTION public.create_sale(
  p_items JSONB,
  p_member_id BIGINT DEFAULT NULL,
  p_paid_amount BIGINT DEFAULT 0,
  p_idempotency_key UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cashier_id UUID;
  v_cashier_name TEXT;
  v_cashier_role TEXT;
  v_elem JSONB;
  v_pid_text TEXT;
  v_qty_text TEXT;
  v_pid BIGINT;
  v_qty INTEGER;
  v_merged_qty INTEGER;
  v_item_map JSONB := '{}'::JSONB;
  v_normalized_items JSONB := '[]'::JSONB;
  v_product_ids BIGINT[] := ARRAY[]::BIGINT[];
  v_request_fingerprint TEXT;
  v_existing_order RECORD;
  v_existing_items JSONB;
  v_existing_member_name TEXT;
  v_member_name TEXT := NULL;
  v_member_status TEXT;
  v_product RECORD;
  v_locked_count INTEGER := 0;
  v_line_subtotal_num NUMERIC(30, 0);
  v_total_num NUMERIC(30, 0) := 0;
  v_total BIGINT;
  v_change BIGINT;
  v_line_records JSONB := '[]'::JSONB;
  v_now TIMESTAMPTZ := pg_catalog.now();
  v_order_id BIGINT;
  v_jakarta_date TEXT;
  v_invoice_number TEXT;
  v_bigint_max CONSTANT NUMERIC(30, 0) := 9223372036854775807;
BEGIN
  -- Step 1: Authenticate caller and verify allowed role (never trust client cashier ID).
  v_cashier_id := auth.uid();
  IF v_cashier_id IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk memproses transaksi.'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.name, p.role
  INTO v_cashier_name, v_cashier_role
  FROM public.profiles AS p
  WHERE p.id = v_cashier_id;

  IF v_cashier_role IS NULL OR v_cashier_role NOT IN ('admin', 'kasir') THEN
    RAISE EXCEPTION 'Akun Anda tidak memiliki izin untuk melakukan transaksi kasir.'
      USING ERRCODE = '42501';
  END IF;

  -- Step 2: Validate top-level arguments.
  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Kunci idempotensi transaksi wajib diisi.'
      USING ERRCODE = '22023';
  END IF;

  IF p_paid_amount IS NULL OR p_paid_amount < 0 OR p_paid_amount > 999999999999 THEN
    RAISE EXCEPTION 'Nominal uang diterima tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  IF p_items IS NULL
     OR pg_catalog.jsonb_typeof(p_items) <> 'array'
     OR pg_catalog.jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Keranjang masih kosong. Tambahkan produk terlebih dahulu.'
      USING ERRCODE = '22023';
  END IF;

  -- Step 3: Validate each cart item and merge duplicate product IDs.
  FOR v_elem IN
    SELECT value FROM pg_catalog.jsonb_array_elements(p_items)
  LOOP
    IF pg_catalog.jsonb_typeof(v_elem) <> 'object' THEN
      RAISE EXCEPTION 'Format item keranjang tidak valid.'
        USING ERRCODE = '22023';
    END IF;

    v_pid_text := v_elem ->> 'product_id';
    v_qty_text := v_elem ->> 'quantity';

    IF v_pid_text IS NULL OR v_pid_text !~ '^[1-9][0-9]*$' THEN
      RAISE EXCEPTION 'ID produk pada keranjang tidak valid.'
        USING ERRCODE = '22023';
    END IF;

    IF v_qty_text IS NULL OR v_qty_text !~ '^[1-9][0-9]*$' THEN
      RAISE EXCEPTION 'Jumlah produk harus berupa bilangan bulat positif.'
        USING ERRCODE = '22023';
    END IF;

    BEGIN
      v_pid := v_pid_text::BIGINT;
      v_qty := v_qty_text::INTEGER;
    EXCEPTION WHEN numeric_value_out_of_range THEN
      RAISE EXCEPTION 'Nilai produk atau jumlah melebihi batas yang diizinkan.'
        USING ERRCODE = '22003';
    END;

    IF v_qty < 1 OR v_qty > 100000 THEN
      RAISE EXCEPTION 'Jumlah tiap produk harus antara 1 sampai 100.000.'
        USING ERRCODE = '22023';
    END IF;

    v_merged_qty := COALESCE((v_item_map ->> v_pid::TEXT)::INTEGER, 0) + v_qty;
    IF v_merged_qty > 100000 THEN
      RAISE EXCEPTION 'Total jumlah produk melebihi batas maksimum 100.000.'
        USING ERRCODE = '22023';
    END IF;

    v_item_map := pg_catalog.jsonb_set(
      v_item_map,
      ARRAY[v_pid::TEXT],
      pg_catalog.to_jsonb(v_merged_qty),
      TRUE
    );
  END LOOP;

  -- Build canonically sorted normalized items array and sorted product_id array.
  SELECT
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'product_id', sorted.product_id,
        'quantity', sorted.quantity
      )
      ORDER BY sorted.product_id ASC
    ),
    pg_catalog.array_agg(sorted.product_id ORDER BY sorted.product_id ASC)
  INTO v_normalized_items, v_product_ids
  FROM (
    SELECT key::BIGINT AS product_id, value::INTEGER AS quantity
    FROM pg_catalog.jsonb_each_text(v_item_map)
  ) AS sorted;

  -- Compute deterministic SHA-256 request fingerprint for idempotency conflict detection.
  v_request_fingerprint := pg_catalog.encode(
    pg_catalog.sha256(
      pg_catalog.convert_to(
        pg_catalog.jsonb_build_object(
          'member_id', p_member_id,
          'paid_amount', p_paid_amount,
          'items', v_normalized_items
        )::TEXT,
        'UTF8'
      )
    ),
    'hex'
  );

  -- Step 4: Scoped idempotency lock + replay / conflict detection.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_cashier_id::TEXT || ':' || p_idempotency_key::TEXT, 0)
  );

  SELECT
    o.id,
    o.invoice_number,
    o.member_id,
    o.cashier_id,
    o.total,
    o.paid_amount,
    o.request_fingerprint,
    o.created_at
  INTO v_existing_order
  FROM public.orders AS o
  WHERE o.cashier_id = v_cashier_id
    AND o.idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing_order.request_fingerprint <> v_request_fingerprint THEN
      RAISE EXCEPTION 'Kunci idempotensi sudah digunakan untuk isi transaksi yang berbeda.'
        USING ERRCODE = '23505';
    END IF;

    IF v_existing_order.member_id IS NOT NULL THEN
      SELECT m.name INTO v_existing_member_name
      FROM public.members AS m
      WHERE m.id = v_existing_order.member_id;
    END IF;

    SELECT COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', oi.id,
          'product_id', oi.product_id,
          'product_name', oi.product_name,
          'price', oi.price,
          'quantity', oi.quantity,
          'subtotal', oi.subtotal
        )
        ORDER BY oi.id ASC
      ),
      '[]'::JSONB
    )
    INTO v_existing_items
    FROM public.order_items AS oi
    WHERE oi.order_id = v_existing_order.id;

    RETURN pg_catalog.jsonb_build_object(
      'success', TRUE,
      'idempotent_replay', TRUE,
      'order_id', v_existing_order.id,
      'invoice_number', v_existing_order.invoice_number,
      'cashier_id', v_existing_order.cashier_id,
      'cashier_name', v_cashier_name,
      'member', CASE
        WHEN v_existing_order.member_id IS NULL THEN NULL
        ELSE pg_catalog.jsonb_build_object(
          'id', v_existing_order.member_id,
          'name', v_existing_member_name
        )
      END,
      'total', v_existing_order.total,
      'paid_amount', v_existing_order.paid_amount,
      'change_amount', (v_existing_order.paid_amount - v_existing_order.total),
      'created_at', v_existing_order.created_at,
      'items', v_existing_items
    );
  END IF;

  -- Step 5: Validate optional member (must exist and be active).
  IF p_member_id IS NOT NULL THEN
    SELECT m.name, m.status
    INTO v_member_name, v_member_status
    FROM public.members AS m
    WHERE m.id = p_member_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pelanggan yang dipilih tidak ditemukan.'
        USING ERRCODE = 'P0002';
    END IF;

    IF v_member_status <> 'aktif' THEN
      RAISE EXCEPTION 'Member % berstatus nonaktif dan tidak dapat digunakan untuk transaksi.', v_member_name
        USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Step 6 & 7: Lock product rows in deterministic ascending ID order, verify stock & authoritative prices.
  FOR v_product IN
    SELECT p.id, p.name, p.price, p.stock
    FROM public.products AS p
    WHERE p.id = ANY(v_product_ids)
    ORDER BY p.id ASC
    FOR UPDATE
  LOOP
    v_locked_count := v_locked_count + 1;
    v_qty := (v_item_map ->> v_product.id::TEXT)::INTEGER;

    IF v_product.price < 0 THEN
      RAISE EXCEPTION 'Harga produk % tidak valid.', v_product.name
        USING ERRCODE = '22023';
    END IF;

    IF v_product.stock < v_qty THEN
      RAISE EXCEPTION 'Stok % tidak cukup (tersisa %).', v_product.name, v_product.stock
        USING ERRCODE = 'P0001';
    END IF;

    v_line_subtotal_num := v_product.price::NUMERIC(30, 0) * v_qty::NUMERIC(30, 0);
    IF v_line_subtotal_num > v_bigint_max THEN
      RAISE EXCEPTION 'Subtotal transaksi melebihi batas nominal yang didukung.'
        USING ERRCODE = '22003';
    END IF;

    v_total_num := v_total_num + v_line_subtotal_num;
    IF v_total_num > v_bigint_max THEN
      RAISE EXCEPTION 'Total transaksi melebihi batas nominal yang didukung.'
        USING ERRCODE = '22003';
    END IF;

    v_line_records := v_line_records || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'product_id', v_product.id,
        'product_name', v_product.name,
        'price', v_product.price,
        'quantity', v_qty,
        'subtotal', v_line_subtotal_num::BIGINT
      )
    );
  END LOOP;

  IF v_locked_count <> pg_catalog.array_length(v_product_ids, 1) THEN
    RAISE EXCEPTION 'Ada produk yang sudah tidak tersedia.'
      USING ERRCODE = 'P0002';
  END IF;

  -- Step 8: Authoritative payment check and change calculation.
  v_total := v_total_num::BIGINT;
  IF p_paid_amount < v_total THEN
    RAISE EXCEPTION 'Uang diterima kurang dari total belanja.'
      USING ERRCODE = '22023';
  END IF;

  v_change := p_paid_amount - v_total;

  -- Step 9: Generate unique concurrency-safe invoice (INV-YYYYMMDD-00001 in Asia/Jakarta).
  v_order_id := pg_catalog.nextval(pg_catalog.pg_get_serial_sequence('public.orders', 'id'));
  v_jakarta_date := pg_catalog.to_char(v_now AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD');
  v_invoice_number := 'INV-' || v_jakarta_date || '-' || pg_catalog.lpad(v_order_id::TEXT, 5, '0');

  -- Step 10: Atomic writes (orders -> order_items -> stock decrement -> inventory_movements).
  INSERT INTO public.orders (
    id,
    invoice_number,
    member_id,
    cashier_id,
    total,
    paid_amount,
    idempotency_key,
    request_fingerprint,
    created_at,
    updated_at
  )
  OVERRIDING SYSTEM VALUE
  VALUES (
    v_order_id,
    v_invoice_number,
    p_member_id,
    v_cashier_id,
    v_total,
    p_paid_amount,
    p_idempotency_key,
    v_request_fingerprint,
    v_now,
    v_now
  );

  INSERT INTO public.order_items (
    order_id,
    product_id,
    product_name,
    price,
    quantity,
    subtotal,
    created_at
  )
  SELECT
    v_order_id,
    line.product_id,
    line.product_name,
    line.price,
    line.quantity,
    line.subtotal,
    v_now
  FROM pg_catalog.jsonb_to_recordset(v_line_records) AS line(
    product_id BIGINT,
    product_name TEXT,
    price BIGINT,
    quantity INTEGER,
    subtotal BIGINT
  );

  UPDATE public.products AS p
  SET stock = p.stock - line.quantity
  FROM pg_catalog.jsonb_to_recordset(v_line_records) AS line(
    product_id BIGINT,
    product_name TEXT,
    price BIGINT,
    quantity INTEGER,
    subtotal BIGINT
  )
  WHERE p.id = line.product_id;

  INSERT INTO public.inventory_movements (
    product_id,
    quantity_change,
    movement_type,
    reason,
    related_order_id,
    user_id,
    created_at
  )
  SELECT
    line.product_id,
    -line.quantity,
    'sale',
    'Penjualan kasir ' || v_invoice_number,
    v_order_id,
    v_cashier_id,
    v_now
  FROM pg_catalog.jsonb_to_recordset(v_line_records) AS line(
    product_id BIGINT,
    product_name TEXT,
    price BIGINT,
    quantity INTEGER,
    subtotal BIGINT
  );

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', oi.id,
        'product_id', oi.product_id,
        'product_name', oi.product_name,
        'price', oi.price,
        'quantity', oi.quantity,
        'subtotal', oi.subtotal
      )
      ORDER BY oi.id ASC
    ),
    '[]'::JSONB
  )
  INTO v_existing_items
  FROM public.order_items AS oi
  WHERE oi.order_id = v_order_id;

  RETURN pg_catalog.jsonb_build_object(
    'success', TRUE,
    'idempotent_replay', FALSE,
    'order_id', v_order_id,
    'invoice_number', v_invoice_number,
    'cashier_id', v_cashier_id,
    'cashier_name', v_cashier_name,
    'member', CASE
      WHEN p_member_id IS NULL THEN NULL
      ELSE pg_catalog.jsonb_build_object('id', p_member_id, 'name', v_member_name)
    END,
    'total', v_total,
    'paid_amount', p_paid_amount,
    'change_amount', v_change,
    'created_at', v_now,
    'items', v_existing_items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_sale(JSONB, BIGINT, BIGINT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_sale(JSONB, BIGINT, BIGINT, UUID) TO authenticated;

-- Admin-only atomic stock restock / adjustment RPC so every manual stock change
-- produces a traceable public.inventory_movements row without granting direct inserts.
CREATE OR REPLACE FUNCTION public.adjust_product_stock(
  p_product_id BIGINT,
  p_quantity_change INTEGER,
  p_movement_type TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_id UUID;
  v_product RECORD;
  v_next_stock INTEGER;
BEGIN
  v_actor_id := auth.uid();
  IF v_actor_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya administrator yang dapat menyesuaikan stok produk.'
      USING ERRCODE = '42501';
  END IF;

  IF p_movement_type NOT IN ('restock', 'adjustment') THEN
    RAISE EXCEPTION 'Tipe pergerakan stok harus restock atau adjustment.'
      USING ERRCODE = '22023';
  END IF;

  IF p_quantity_change IS NULL OR p_quantity_change = 0 THEN
    RAISE EXCEPTION 'Perubahan stok tidak boleh bernilai nol.'
      USING ERRCODE = '22023';
  END IF;

  IF p_movement_type = 'restock' AND p_quantity_change < 0 THEN
    RAISE EXCEPTION 'Penambahan stok (restock) harus bernilai positif.'
      USING ERRCODE = '22023';
  END IF;

  SELECT p.id, p.name, p.stock
  INTO v_product
  FROM public.products AS p
  WHERE p.id = p_product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produk tidak ditemukan.'
      USING ERRCODE = 'P0002';
  END IF;

  v_next_stock := v_product.stock + p_quantity_change;
  IF v_next_stock < 0 THEN
    RAISE EXCEPTION 'Stok akhir produk % tidak boleh kurang dari 0 (stok saat ini %).', v_product.name, v_product.stock
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.products
  SET stock = v_next_stock
  WHERE id = v_product.id;

  INSERT INTO public.inventory_movements (
    product_id,
    quantity_change,
    movement_type,
    reason,
    related_order_id,
    user_id
  )
  VALUES (
    v_product.id,
    p_quantity_change,
    p_movement_type,
    NULLIF(pg_catalog.btrim(COALESCE(p_reason, '')), ''),
    NULL,
    v_actor_id
  );

  RETURN pg_catalog.jsonb_build_object(
    'success', TRUE,
    'product_id', v_product.id,
    'previous_stock', v_product.stock,
    'quantity_change', p_quantity_change,
    'new_stock', v_next_stock,
    'movement_type', p_movement_type
  );
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_product_stock(BIGINT, INTEGER, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_product_stock(BIGINT, INTEGER, TEXT, TEXT) TO authenticated;
