ALTER TABLE mail_jobs
  ADD COLUMN attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  ADD COLUMN available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ADD COLUMN attempt_started_at timestamptz,
  ADD COLUMN unknown_at timestamptz,
  ADD COLUMN failed_at timestamptz,
  ADD COLUMN last_error text;

CREATE INDEX mail_jobs_ready_idx ON mail_jobs (available_at, created_at, id)
  WHERE finished_at IS NULL;
CREATE INDEX mail_jobs_unknown_idx ON mail_jobs (unknown_at)
  WHERE unknown_at IS NOT NULL;
