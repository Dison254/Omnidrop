-- Revert the sample product inserted by 000005_sample_product.up.sql
DELETE FROM inventory_movements
 WHERE variant_id IN (SELECT id FROM product_variants WHERE sku = 'SAM-A55-128-BLK')
   AND reference_type = 'seed';

DELETE FROM product_images
 WHERE product_id IN (SELECT id FROM products WHERE slug = 'samsung-galaxy-a55-5g');

DELETE FROM product_variants
 WHERE sku = 'SAM-A55-128-BLK';

DELETE FROM products
 WHERE slug = 'samsung-galaxy-a55-5g';
