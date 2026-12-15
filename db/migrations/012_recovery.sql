CREATE TABLE app_settings (
  key text PRIMARY KEY,
  value text NOT NULL
);

INSERT INTO app_settings (key, value) VALUES ('admin_session_epoch', 'initial');

ALTER TABLE publishers ADD COLUMN recovery_key text UNIQUE;

CREATE TABLE recovery_held_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel text NOT NULL CHECK (channel IN ('email', 'telegram')),
  source_id uuid NOT NULL,
  kind text,
  held_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  payload jsonb NOT NULL
);

CREATE INDEX recovery_held_jobs_held_idx ON recovery_held_jobs (held_at);
