-- Migration 000006:
-- 1. Ensure public.users.id matches auth.users.id (same UUID identity).
-- 2. Block account deletion (by user or admin) if any order is not 'delivered' or 'cancelled'.
-- 3. On account deletion (from either public.users or auth.users):
--      - Delete both public.users and auth.users records + personal user details (cart, wishlist,
--        addresses, tokens, phone verifications, notifications).
--      - Preserve application/business records (orders, order_items, payments, deliveries,
--        inventory_movements, product_reviews, after_sales_requests, coupon_redemptions,
--        support_conversations/messages, audit_logs) by setting user/address FKs to NULL.
-- 4. On re-signup with the same email, Supabase issues a new auth.users.id and the user gets
--    a brand new identity in both auth.users and public.users.

-- ============================================================================
-- A. Preserve application records when a user (or their addresses/rider) is deleted
-- ============================================================================

-- Orders: keep order & financial history, clear customer_id / address_id
ALTER TABLE orders ALTER COLUMN customer_id DROP NOT NULL;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_customer_id_fkey;
ALTER TABLE orders ADD CONSTRAINT orders_customer_id_fkey
  FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE orders ALTER COLUMN address_id DROP NOT NULL;
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_address_id_fkey;
ALTER TABLE orders ADD CONSTRAINT orders_address_id_fkey
  FOREIGN KEY (address_id) REFERENCES addresses(id) ON DELETE SET NULL;

-- Order status history, inventory movements, audit logs
ALTER TABLE order_status_history DROP CONSTRAINT IF EXISTS order_status_history_changed_by_fkey;
ALTER TABLE order_status_history ADD CONSTRAINT order_status_history_changed_by_fkey
  FOREIGN KEY (changed_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE inventory_movements DROP CONSTRAINT IF EXISTS inventory_movements_performed_by_fkey;
ALTER TABLE inventory_movements ADD CONSTRAINT inventory_movements_performed_by_fkey
  FOREIGN KEY (performed_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE audit_logs DROP CONSTRAINT IF EXISTS audit_logs_user_id_fkey;
ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;

-- Reviews, after-sales, coupon redemptions
ALTER TABLE product_reviews ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE product_reviews DROP CONSTRAINT IF EXISTS product_reviews_user_id_fkey;
ALTER TABLE product_reviews ADD CONSTRAINT product_reviews_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE after_sales_requests ALTER COLUMN customer_id DROP NOT NULL;
ALTER TABLE after_sales_requests DROP CONSTRAINT IF EXISTS after_sales_requests_customer_id_fkey;
ALTER TABLE after_sales_requests ADD CONSTRAINT after_sales_requests_customer_id_fkey
  FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE coupon_redemptions ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE coupon_redemptions DROP CONSTRAINT IF EXISTS coupon_redemptions_user_id_fkey;
ALTER TABLE coupon_redemptions ADD CONSTRAINT coupon_redemptions_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;

-- Support conversations & messages
ALTER TABLE support_conversations ALTER COLUMN customer_id DROP NOT NULL;
ALTER TABLE support_conversations DROP CONSTRAINT IF EXISTS support_conversations_customer_id_fkey;
ALTER TABLE support_conversations ADD CONSTRAINT support_conversations_customer_id_fkey
  FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE support_conversations DROP CONSTRAINT IF EXISTS support_conversations_assigned_admin_id_fkey;
ALTER TABLE support_conversations ADD CONSTRAINT support_conversations_assigned_admin_id_fkey
  FOREIGN KEY (assigned_admin_id) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE support_messages ALTER COLUMN sender_id DROP NOT NULL;
ALTER TABLE support_messages DROP CONSTRAINT IF EXISTS support_messages_sender_id_fkey;
ALTER TABLE support_messages ADD CONSTRAINT support_messages_sender_id_fkey
  FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE SET NULL;

-- Rider profile is personal -> cascade when user is deleted;
-- delivery/COD/earnings records belong to the application -> set rider_id to NULL.
ALTER TABLE riders DROP CONSTRAINT IF EXISTS riders_user_id_fkey;
ALTER TABLE riders ADD CONSTRAINT riders_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE;

ALTER TABLE deliveries DROP CONSTRAINT IF EXISTS deliveries_rider_id_fkey;
ALTER TABLE deliveries ADD CONSTRAINT deliveries_rider_id_fkey
  FOREIGN KEY (rider_id) REFERENCES riders(id) ON DELETE SET NULL;

ALTER TABLE cod_collections ALTER COLUMN rider_id DROP NOT NULL;
ALTER TABLE cod_collections DROP CONSTRAINT IF EXISTS fk_cod_rider;
ALTER TABLE cod_collections ADD CONSTRAINT fk_cod_rider
  FOREIGN KEY (rider_id) REFERENCES riders(id) ON DELETE SET NULL;

ALTER TABLE rider_assignments ALTER COLUMN rider_id DROP NOT NULL;
ALTER TABLE rider_assignments DROP CONSTRAINT IF EXISTS rider_assignments_rider_id_fkey;
ALTER TABLE rider_assignments ADD CONSTRAINT rider_assignments_rider_id_fkey
  FOREIGN KEY (rider_id) REFERENCES riders(id) ON DELETE SET NULL;

ALTER TABLE rider_assignments DROP CONSTRAINT IF EXISTS rider_assignments_assigned_by_fkey;
ALTER TABLE rider_assignments ADD CONSTRAINT rider_assignments_assigned_by_fkey
  FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE rider_earnings ALTER COLUMN rider_id DROP NOT NULL;
ALTER TABLE rider_earnings DROP CONSTRAINT IF EXISTS rider_earnings_rider_id_fkey;
ALTER TABLE rider_earnings ADD CONSTRAINT rider_earnings_rider_id_fkey
  FOREIGN KEY (rider_id) REFERENCES riders(id) ON DELETE SET NULL;

-- ============================================================================
-- B. Keep public.users.id identical to auth.users.id
-- ============================================================================

CREATE OR REPLACE FUNCTION public.enforce_public_user_matches_auth_id()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.auth_id IS NOT NULL THEN
    NEW.id := NEW.auth_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_public_user_matches_auth_id ON public.users;
CREATE TRIGGER trg_enforce_public_user_matches_auth_id
  BEFORE INSERT ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_public_user_matches_auth_id();

-- Automatically provision or link public.users when a user signs up in Supabase Auth.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name  TEXT;
  v_phone TEXT;
BEGIN
  v_name := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), 'Customer');
  v_phone := NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'phone', NEW.phone, '')), '');

  -- Link pre-seeded row (e.g. default admin/rider) if present with matching email and no auth_id yet
  UPDATE public.users
     SET auth_id = NEW.id,
         updated_at = now()
   WHERE lower(email) = lower(NEW.email)
     AND auth_id IS NULL
     AND deleted_at IS NULL;

  IF FOUND THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.users (id, auth_id, full_name, email, phone, role)
  VALUES (NEW.id, NEW.id, v_name, lower(NEW.email), v_phone, 'customer')
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
    CREATE TRIGGER on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW
      EXECUTE FUNCTION public.handle_new_auth_user();
  END IF;
END $$;

-- ============================================================================
-- C. Guard against deleting a user with active / pending / uncanceled orders
-- ============================================================================

CREATE OR REPLACE FUNCTION public.prevent_user_delete_with_open_orders()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM public.orders
     WHERE customer_id = OLD.id
       AND order_status NOT IN ('delivered', 'cancelled')
  ) THEN
    RAISE EXCEPTION 'Cannot delete account while you have pending or active orders. Wait until all orders are delivered or cancelled.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_user_delete_with_open_orders ON public.users;
CREATE TRIGGER trg_prevent_user_delete_with_open_orders
  BEFORE DELETE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_user_delete_with_open_orders();

-- ============================================================================
-- D. Sync deletion both ways (public.users <-> auth.users) without recursion
-- ============================================================================

CREATE OR REPLACE FUNCTION public.sync_delete_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF current_setting('app.deleting_user', true) = '1' THEN
    RETURN OLD;
  END IF;

  PERFORM set_config('app.deleting_user', '1', true);
  DELETE FROM auth.users WHERE id = COALESCE(OLD.auth_id, OLD.id);
  PERFORM set_config('app.deleting_user', '0', true);
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_delete_auth_user ON public.users;
CREATE TRIGGER trg_sync_delete_auth_user
  AFTER DELETE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_delete_auth_user();

CREATE OR REPLACE FUNCTION public.sync_delete_public_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF current_setting('app.deleting_user', true) = '1' THEN
    RETURN OLD;
  END IF;

  PERFORM set_config('app.deleting_user', '1', true);
  DELETE FROM public.users WHERE auth_id = OLD.id OR id = OLD.id;
  PERFORM set_config('app.deleting_user', '0', true);
  RETURN OLD;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    DROP TRIGGER IF EXISTS trg_sync_delete_public_user ON auth.users;
    CREATE TRIGGER trg_sync_delete_public_user
      AFTER DELETE ON auth.users
      FOR EACH ROW
      EXECUTE FUNCTION public.sync_delete_public_user();
  END IF;
END $$;

-- ============================================================================
-- E. Self-service RPC for a signed-in user to delete their own account
-- ============================================================================

CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Triggers check active orders, clear personal tables, preserve app records,
  -- and remove both public.users and auth.users rows.
  DELETE FROM public.users WHERE auth_id = v_uid OR id = v_uid;
END;
$$;
