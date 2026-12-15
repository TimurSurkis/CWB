ALTER TABLE event_versions ADD COLUMN replaced_at timestamptz;

WITH history AS (
  SELECT id, lead(published_at) OVER (PARTITION BY event_id ORDER BY published_at, id) AS replaced_at
  FROM event_versions
)
UPDATE event_versions v SET replaced_at = h.replaced_at
FROM history h WHERE h.id = v.id AND h.replaced_at IS NOT NULL;

CREATE TABLE event_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid REFERENCES events,
  version_id uuid,
  reason text CHECK (reason IN ('spam', 'content', 'information', 'other')),
  comment text CHECK (char_length(comment) <= 1000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'rejected', 'unreviewed')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  closed_at timestamptz,
  FOREIGN KEY (event_id, version_id) REFERENCES event_versions (event_id, id),
  CHECK (status <> 'pending' OR (event_id IS NOT NULL AND version_id IS NOT NULL AND reason IS NOT NULL))
);

CREATE INDEX event_reports_pending_idx ON event_reports (created_at, id) WHERE status = 'pending';

CREATE TABLE report_rate_entries (
  visitor_key text NOT NULL,
  expires_at timestamptz NOT NULL
);

CREATE INDEX report_rate_visitor_idx ON report_rate_entries (visitor_key, expires_at);
CREATE INDEX report_rate_expiry_idx ON report_rate_entries (expires_at);
