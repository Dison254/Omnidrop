-- Make phone optional and non-unique; only email is unique.
ALTER TABLE users
  ALTER COLUMN phone DROP NOT NULL;

ALTER TABLE users
  DROP CONSTRAINT IF EXISTS users_phone_key;

DROP INDEX IF EXISTS users_phone_key;
DROP INDEX IF EXISTS idx_users_phone;

CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone IS NOT NULL;
