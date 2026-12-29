make a migration to add 40 products to database
image urls from internet-- Sample idempotent migration: inserts 1 real published product with an internet image URL,
-- variant, opening stock, and inventory movement.
-- All money is BIGINT in minor units (KES cents): KSh 45,000 = 4500000.

DO $$
DECLARE
  v_cat_id     UUID;
  v_brand_id   UUID;
  v_product_id UUID;
  v_variant_id UUID;
BEGIN
  -- 1. Category
  INSERT INTO categories (name, slug, description, is_active)
  VALUES ('Smartphones', 'smartphones', 'Android and iOS smartphones', true)
  ON CONFLICT (slug) DO UPDATE SET name = categories.name
  RETURNING id INTO v_cat_id;

  -- 2. Brand
  INSERT INTO brands (name, description)
  VALUES ('Samsung', 'Samsung Electronics')
  ON CONFLICT (name) DO UPDATE SET name = brands.name
  RETURNING id INTO v_brand_id;

  -- 3. Product (published so it appears immediately in the storefront)
  INSERT INTO products (
    category_id,
    brand_id,
    name,
    slug,
    description,
    specifications,
    warranty_period_days,
    return_period_days,
    status
  )
  VALUES (
    v_cat_id,
    v_brand_id,
    'Samsung Galaxy A55 5G',
    'samsung-galaxy-a55-5g',
    '6.6-inch 120Hz Super AMOLED display, 50MP triple camera with OIS, 5000mAh battery, and IP67 water resistance. Sealed OEM unit.',
    '{
      "Tagline": "6.6\" 120Hz AMOLED · 50MP OIS · 5000mAh",
      "Display": "6.6\" Super AMOLED, 120Hz",
      "Processor": "Exynos 1480",
      "RAM / Storage": "8GB / 128GB",
      "Camera": "50MP + 12MP + 5MP Triple",
      "Battery": "5000mAh, 25W Fast Charge"
    }'::jsonb,
    365,
    7,
    'published'
  )
  ON CONFLICT (slug) DO UPDATE
    SET status = 'published',
        updated_at = now()
  RETURNING id INTO v_product_id;

  -- 4. Variant (128GB Black · KSh 45,000 selling / KSh 38,000 cost)
  INSERT INTO product_variants (
    product_id,
    sku,
    attributes,
    price,
    cost_price,
    stock_quantity,
    reserved_quantity,
    low_stock_threshold,
    is_active
  )
  VALUES (
    v_product_id,
    'SAM-A55-128-BLK',
    '{"colour": "Black", "storage": "128GB"}'::jsonb,
    4500000,
    3800000,
    10,
    0,
    3,
    true
  )
  ON CONFLICT (sku) DO UPDATE
    SET price = EXCLUDED.price,
        is_active = true
  RETURNING id INTO v_variant_id;

  -- 5. Product image (internet URL, inserted only if not already present)
  IF NOT EXISTS (
    SELECT 1 FROM product_images WHERE product_id = v_product_id AND display_order = 0
  ) THEN
    INSERT INTO product_images (product_id, variant_id, image_url, display_order)
    VALUES (
      v_product_id,
      v_variant_id,
      'https://images.unsplash.com/photo-1610945415295-d9bbf067e59c?auto=format&fit=crop&w=1000&q=80',
      0
    );
  END IF;

  -- 6. Opening stock movement (inserted once)
  IF NOT EXISTS (
    SELECT 1 FROM inventory_movements
    WHERE variant_id = v_variant_id AND movement_type = 'stock_received' AND reference_type = 'seed'
  ) THEN
    INSERT INTO inventory_movements (variant_id, movement_type, quantity, reference_type)
    VALUES (v_variant_id, 'stock_received', 10, 'seed');
  END IF;
END $$;
