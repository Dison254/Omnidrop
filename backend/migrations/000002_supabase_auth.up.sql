-- Link public.users to Supabase Auth (auth.users.id).
-- Keep password_hash nullable so Supabase-managed accounts do not store local password hashes.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS auth_id UUID UNIQUE;

ALTER TABLE users
  ALTER COLUMN password_hash DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_users_auth_id ON users(auth_id) WHERE auth_id IS NOT NULL;
