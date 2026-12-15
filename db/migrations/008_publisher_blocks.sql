CREATE TABLE publisher_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_id uuid NOT NULL REFERENCES publishers,
  actor text NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ends_at timestamptz,
  lifted_at timestamptz,
  lifted_by text,
  CHECK (ends_at IS NULL OR ends_at > created_at)
);

CREATE INDEX publisher_blocks_active_idx ON publisher_blocks (publisher_id) WHERE lifted_at IS NULL;

CREATE VIEW active_publisher_blocks AS
SELECT * FROM publisher_blocks
WHERE lifted_at IS NULL AND (ends_at IS NULL OR ends_at > clock_timestamp());

CREATE VIEW recent_violation_events AS
SELECT e.publisher_id, e.id AS event_id
FROM event_reports r JOIN events e ON e.id = r.event_id
WHERE r.status = 'confirmed' AND r.closed_at > clock_timestamp() - interval '12 months'
UNION
SELECT e.publisher_id, e.id
FROM event_visibility_decisions d JOIN events e ON e.id = d.event_id
WHERE d.manual_violation AND d.violation_revoked_at IS NULL
  AND d.decided_at > clock_timestamp() - interval '12 months';

CREATE TABLE publisher_block_basis (
  block_id uuid NOT NULL REFERENCES publisher_blocks ON DELETE CASCADE,
  event_id uuid NOT NULL,
  PRIMARY KEY (block_id, event_id)
);

ALTER TABLE mail_jobs DROP CONSTRAINT mail_jobs_kind_check;
ALTER TABLE mail_jobs ADD CHECK (kind IN ('confirm', 'manage', 'published', 'rejected', 'expired', 'blocked'));
