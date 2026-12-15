ALTER TABLE publishers ADD COLUMN deletion_requested_at timestamptz;

CREATE INDEX publishers_deletion_idx ON publishers (deletion_requested_at)
  WHERE deletion_requested_at IS NOT NULL;
