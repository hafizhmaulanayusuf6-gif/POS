-- Local development seed data (non-sensitive catalog items only).
-- Never hardcode user passwords, service keys, or fake admin UUIDs here.
-- Provision the first admin using docs/SUPABASE_SETUP.md and supabase/bootstrap/promote_first_admin.sql.

INSERT INTO public.categories (name)
VALUES
  ('Sembako'),
  ('Minuman'),
  ('Kebutuhan Rumah'),
  ('Bahan Kue')
ON CONFLICT ((pg_catalog.lower(pg_catalog.btrim(name)))) DO NOTHING;

INSERT INTO public.products (name, description, category_id, price, stock)
SELECT
  item.name,
  item.description,
  c.id,
  item.price,
  item.stock
FROM (
  VALUES
    ('Beras Pandan Wangi 5 kg', 'Beras pulen kemasan 5 kilogram untuk kebutuhan rumah tangga.', 'Sembako', 78000::BIGINT, 25),
    ('Minyak Goreng Kemasan 2 L', 'Minyak goreng sawit kemasan pouch 2 liter.', 'Sembako', 36000::BIGINT, 30),
    ('Gula Pasir Kristal 1 kg', 'Gula pasir putih kemasan 1 kilogram.', 'Sembako', 14500::BIGINT, 40),
    ('Kopi Bubuk Robusta 250 g', 'Kopi bubuk robusta panggang sedang kemasan 250 gram.', 'Minuman', 28000::BIGINT, 18),
    ('Susu UHT Full Cream 1 L', 'Susu UHT rasa tawar kemasan kotak 1 liter.', 'Minuman', 20000::BIGINT, 24),
    ('Air Mineral Galon 19 L', 'Air mineral isi ulang galon 19 liter.', 'Minuman', 21000::BIGINT, 0)
) AS item(name, description, category_name, price, stock)
JOIN public.categories AS c
  ON pg_catalog.lower(pg_catalog.btrim(c.name)) = pg_catalog.lower(pg_catalog.btrim(item.category_name))
WHERE NOT EXISTS (
  SELECT 1 FROM public.products AS p WHERE p.name = item.name
);
