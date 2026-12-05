-- Migration 03: Master data tables (categories, products, members)
-- Preserves Laravel validation bounds, integer IDR prices, and RESTRICT delete integrity.

CREATE TABLE IF NOT EXISTS public.categories (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(name)) BETWEEN 1 AND 255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_name_lower
  ON public.categories (pg_catalog.lower(pg_catalog.btrim(name)));

DROP TRIGGER IF EXISTS trg_categories_set_updated_at ON public.categories;
CREATE TRIGGER trg_categories_set_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.products (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(name)) BETWEEN 1 AND 255),
  description TEXT NOT NULL CHECK (pg_catalog.char_length(description) <= 5000),
  category_id BIGINT NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  price BIGINT NOT NULL CHECK (price >= 0 AND price <= 9999999999),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  image_path TEXT NULL CHECK (image_path IS NULL OR pg_catalog.char_length(pg_catalog.btrim(image_path)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS idx_products_category_id
  ON public.products (category_id);

CREATE INDEX IF NOT EXISTS idx_products_stock
  ON public.products (stock);

CREATE INDEX IF NOT EXISTS idx_products_name
  ON public.products (name);

DROP TRIGGER IF EXISTS trg_products_set_updated_at ON public.products;
CREATE TRIGGER trg_products_set_updated_at
  BEFORE UPDATE ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.members (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(name)) BETWEEN 1 AND 255),
  address TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(address)) BETWEEN 1 AND 1000),
  phone TEXT NOT NULL CHECK (
    pg_catalog.char_length(pg_catalog.btrim(phone)) BETWEEN 1 AND 20
    AND phone ~ '^[0-9+\-\s()]+$'
  ),
  email TEXT NOT NULL CHECK (pg_catalog.char_length(pg_catalog.btrim(email)) BETWEEN 3 AND 255),
  status TEXT NOT NULL DEFAULT 'aktif' CHECK (status IN ('aktif', 'nonaktif')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_members_email_lower
  ON public.members (pg_catalog.lower(pg_catalog.btrim(email)));

CREATE INDEX IF NOT EXISTS idx_members_status
  ON public.members (status);

DROP TRIGGER IF EXISTS trg_members_set_updated_at ON public.members;
CREATE TRIGGER trg_members_set_updated_at
  BEFORE UPDATE ON public.members
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();
