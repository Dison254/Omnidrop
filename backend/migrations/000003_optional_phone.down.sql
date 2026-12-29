DROP INDEX IF EXISTS idx_users_phone;

ALTER TABLE users
  ALTER COLUMN phone SET NOT NULL;

ALTER TABLE users
  ADD CONSTRAINT users_phone_key UNIQUE (phone);
