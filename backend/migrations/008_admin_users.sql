-- Admin user management: block accounts, remember last sign-in
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_blocked   BOOLEAN     NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS blocked_at   TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS users_created_idx ON users (created_at DESC);
