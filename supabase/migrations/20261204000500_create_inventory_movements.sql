-- Migration 05: Inventory movements audit ledger
-- Tracks every stock delta from sales, restocks, and manual adjustments.

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  quantity_change INTEGER NOT NULL CHECK (quantity_change <> 0),
  movement_type TEXT NOT NULL CHECK (movement_type IN ('sale', 'restock', 'adjustment')),
  reason TEXT NULL CHECK (reason IS NULL OR pg_catalog.char_length(reason) <= 500),
  related_order_id BIGINT NULL REFERENCES public.orders(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT chk_inventory_movements_semantics CHECK (
    (movement_type = 'sale' AND quantity_change < 0 AND related_order_id IS NOT NULL)
    OR (movement_type = 'restock' AND quantity_change > 0 AND related_order_id IS NULL)
    OR (movement_type = 'adjustment' AND quantity_change <> 0 AND related_order_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_product_created
  ON public.inventory_movements (product_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_order_id
  ON public.inventory_movements (related_order_id)
  WHERE related_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_inventory_movements_user_id
  ON public.inventory_movements (user_id);
