-- Migration 04: Transaction tables (orders, order_items)
-- Preserves immutable product/price snapshots and adds cashier_id + scoped idempotency.

CREATE TABLE IF NOT EXISTS public.orders (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  invoice_number TEXT NOT NULL UNIQUE CHECK (invoice_number ~ '^INV-[0-9]{8}-[0-9]{5,}$'),
  member_id BIGINT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  cashier_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  total BIGINT NOT NULL CHECK (total >= 0),
  paid_amount BIGINT NOT NULL CHECK (paid_amount >= total),
  idempotency_key UUID NOT NULL,
  request_fingerprint TEXT NOT NULL CHECK (pg_catalog.char_length(request_fingerprint) = 64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT uq_orders_cashier_idempotency UNIQUE (cashier_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_orders_created_at_id_desc
  ON public.orders (created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_orders_member_id
  ON public.orders (member_id)
  WHERE member_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_cashier_id
  ON public.orders (cashier_id);

DROP TRIGGER IF EXISTS trg_orders_set_updated_at ON public.orders;
CREATE TRIGGER trg_orders_set_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.order_items (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id BIGINT NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(product_name)) BETWEEN 1 AND 255),
  price BIGINT NOT NULL CHECK (price >= 0 AND price <= 9999999999),
  quantity INTEGER NOT NULL CHECK (quantity > 0 AND quantity <= 100000),
  subtotal BIGINT NOT NULL CHECK (subtotal = price * quantity),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id
  ON public.order_items (order_id);

CREATE INDEX IF NOT EXISTS idx_order_items_product_id
  ON public.order_items (product_id);
