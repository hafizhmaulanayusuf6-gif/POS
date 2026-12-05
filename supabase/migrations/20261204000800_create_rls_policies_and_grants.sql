-- Migration 08: Explicit least-privilege table grants and Row Level Security (RLS) policies
-- Enforces the exact Admin / Kasir / Anonymous security matrix at the PostgreSQL layer.

-- 1. Revoke all default/public privileges on application tables and sequences.
REVOKE ALL ON TABLE
  public.profiles,
  public.categories,
  public.products,
  public.members,
  public.orders,
  public.order_items,
  public.inventory_movements
FROM PUBLIC, anon, authenticated;

REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;

-- 2. Grant minimum table privileges to authenticated role (RLS further scopes every row).
-- Note: profiles only grants UPDATE on (name); role and email are blocked at both grant and trigger levels.
GRANT SELECT, UPDATE (name) ON TABLE public.profiles TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.categories,
  public.products,
  public.members
TO authenticated;

GRANT USAGE, SELECT ON SEQUENCE
  public.categories_id_seq,
  public.products_id_seq,
  public.members_id_seq
TO authenticated;

-- Direct client INSERT/UPDATE/DELETE on orders, order_items, and inventory_movements are revoked.
-- Orders are created exclusively via public.create_sale(); stock adjustments via public.adjust_product_stock().
GRANT SELECT ON TABLE
  public.orders,
  public.order_items,
  public.inventory_movements
TO authenticated;

-- Ensure service_role retains full access for trusted Edge Functions and administrative operations.
GRANT ALL ON TABLE
  public.profiles,
  public.categories,
  public.products,
  public.members,
  public.orders,
  public.order_items,
  public.inventory_movements
TO service_role;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- 3. Enable RLS on every application table.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;

-- 4. Profiles policies
DROP POLICY IF EXISTS profiles_select_admin_or_self ON public.profiles;
CREATE POLICY profiles_select_admin_or_self
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_admin()) OR id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profiles_update_self_name ON public.profiles;
CREATE POLICY profiles_update_self_name
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- 5. Categories policies (Admin CRUD, Kasir SELECT only)
DROP POLICY IF EXISTS categories_select_staff ON public.categories;
CREATE POLICY categories_select_staff
  ON public.categories
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_staff()));

DROP POLICY IF EXISTS categories_insert_admin ON public.categories;
CREATE POLICY categories_insert_admin
  ON public.categories
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS categories_update_admin ON public.categories;
CREATE POLICY categories_update_admin
  ON public.categories
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS categories_delete_admin ON public.categories;
CREATE POLICY categories_delete_admin
  ON public.categories
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_admin()));

-- 6. Products policies (Admin CRUD, Kasir SELECT only)
DROP POLICY IF EXISTS products_select_staff ON public.products;
CREATE POLICY products_select_staff
  ON public.products
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_staff()));

DROP POLICY IF EXISTS products_insert_admin ON public.products;
CREATE POLICY products_insert_admin
  ON public.products
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS products_update_admin ON public.products;
CREATE POLICY products_update_admin
  ON public.products
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS products_delete_admin ON public.products;
CREATE POLICY products_delete_admin
  ON public.products
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_admin()));

-- 7. Members policies (Admin CRUD, Kasir SELECT active members only)
DROP POLICY IF EXISTS members_select_admin_or_active_kasir ON public.members;
CREATE POLICY members_select_admin_or_active_kasir
  ON public.members
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_admin())
    OR ((SELECT public.current_user_role()) = 'kasir' AND status = 'aktif')
  );

DROP POLICY IF EXISTS members_insert_admin ON public.members;
CREATE POLICY members_insert_admin
  ON public.members
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS members_update_admin ON public.members;
CREATE POLICY members_update_admin
  ON public.members
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

DROP POLICY IF EXISTS members_delete_admin ON public.members;
CREATE POLICY members_delete_admin
  ON public.members
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_admin()));

-- 8. Orders policies (Admin SELECT only; no direct client writes)
DROP POLICY IF EXISTS orders_select_admin ON public.orders;
CREATE POLICY orders_select_admin
  ON public.orders
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_admin()));

-- 9. Order Items policies (Admin SELECT only; no direct client writes)
DROP POLICY IF EXISTS order_items_select_admin ON public.order_items;
CREATE POLICY order_items_select_admin
  ON public.order_items
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_admin()));

-- 10. Inventory Movements policies (Admin SELECT only; writes through RPCs)
DROP POLICY IF EXISTS inventory_movements_select_admin ON public.inventory_movements;
CREATE POLICY inventory_movements_select_admin
  ON public.inventory_movements
  FOR SELECT
  TO authenticated
  USING ((SELECT public.is_admin()));
