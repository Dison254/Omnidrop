-- Seed canonical roles and default admin + rider accounts (idempotent).
-- Safe to run in Supabase SQL Editor or via golang-migrate.
--
-- NOTE: Passwords are managed by Supabase Auth (auth.users).
-- If admin@sparkdrop.co.ke or rider@sparkdrop.co.ke already exist in Supabase Auth,
-- this migration automatically links their auth_id.
-- Otherwise, create those users in Supabase Auth (or sign up) and re-run this UPDATE:
--   UPDATE public.users u
--      SET auth_id = a.id
--     FROM auth.users a
--    WHERE lower(a.email) = lower(u.email) AND u.auth_id IS NULL;

-- 1. Seed roles table
INSERT INTO roles (name, description) VALUES
  ('customer', 'Can browse catalogue, manage cart, place orders, pay, and track deliveries'),
  ('admin',    'Full operational access to products, inventory, orders, payments, riders, zones, and analytics'),
  ('rider',    'Can receive delivery assignments, share live GPS, record COD collections, and verify OTP')
ON CONFLICT (name) DO NOTHING;

-- 2. Default Admin user (edit email/phone below if needed before running)
INSERT INTO users (full_name, email, phone, role, status, phone_verified_at)
VALUES (
  'SparkDrop Admin',
  'admin@sparkdrop.co.ke',
  '254700000001',
  'admin'::user_role,
  'active'::user_status,
  now()
)
ON CONFLICT (email) DO UPDATE
SET role = 'admin'::user_role,
    status = 'active'::user_status,
    phone_verified_at = COALESCE(users.phone_verified_at, now()),
    updated_at = now();

-- 3. Default Rider user (edit email/phone below if needed before running)
INSERT INTO users (full_name, email, phone, role, status, phone_verified_at)
VALUES (
  'SparkDrop Rider',
  'rider@sparkdrop.co.ke',
  '254700000002',
  'rider'::user_role,
  'active'::user_status,
  now()
)
ON CONFLICT (email) DO UPDATE
SET role = 'rider'::user_role,
    status = 'active'::user_status,
    phone_verified_at = COALESCE(users.phone_verified_at, now()),
    updated_at = now();

-- 4. Approved rider profile assigned to the Chuka delivery zone (KSh 250 = 25000 minor units)
INSERT INTO riders (user_id, approval_status, availability_status, phone_number, vehicle_type, zone_id, commission_per_delivery)
SELECT
  u.id,
  'approved'::approval_status,
  'available'::availability_status,
  COALESCE(u.phone, '254700000002'),
  'Motorbike',
  (SELECT id FROM delivery_zones WHERE town ILIKE 'Chuka' ORDER BY created_at LIMIT 1),
  25000
FROM users u
WHERE lower(u.email) = 'rider@sparkdrop.co.ke'
ON CONFLICT (user_id) DO UPDATE
SET approval_status = 'approved'::approval_status,
    availability_status = 'available'::availability_status;

-- 5. Link auth_id automatically if matching users already exist in Supabase Auth (auth.users)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    UPDATE public.users u
       SET auth_id = a.id,
           updated_at = now()
      FROM auth.users a
     WHERE lower(a.email) = lower(u.email)
       AND lower(u.email) IN ('admin@sparkdrop.co.ke', 'rider@sparkdrop.co.ke')
       AND u.auth_id IS NULL;
  END IF;
END $$;
