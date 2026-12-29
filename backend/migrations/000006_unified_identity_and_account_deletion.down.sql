-- Revert 000006_unified_identity_and_account_deletion.up.sql
DROP FUNCTION IF EXISTS public.delete_my_account();

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'auth' AND table_name = 'users') THEN
    DROP TRIGGER IF EXISTS trg_sync_delete_public_user ON auth.users;
    DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
  END IF;
END $$;

DROP TRIGGER IF EXISTS trg_sync_delete_auth_user ON public.users;
DROP TRIGGER IF EXISTS trg_prevent_user_delete_with_open_orders ON public.users;
DROP TRIGGER IF EXISTS trg_enforce_public_user_matches_auth_id ON public.users;

DROP FUNCTION IF EXISTS public.sync_delete_public_user();
DROP FUNCTION IF EXISTS public.sync_delete_auth_user();
DROP FUNCTION IF EXISTS public.prevent_user_delete_with_open_orders();
DROP FUNCTION IF EXISTS public.handle_new_auth_user();
DROP FUNCTION IF EXISTS public.enforce_public_user_matches_auth_id();
