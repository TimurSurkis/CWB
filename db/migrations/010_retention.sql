ALTER TABLE publishers ALTER COLUMN email DROP NOT NULL;
ALTER TABLE publishers ADD COLUMN last_activity_at timestamptz NOT NULL DEFAULT clock_timestamp();

CREATE INDEX events_published_version_idx ON events (published_version_id);
CREATE INDEX event_versions_replaced_idx ON event_versions (replaced_at) WHERE replaced_at IS NOT NULL;
CREATE INDEX event_reports_version_idx ON event_reports (version_id);
CREATE INDEX event_reports_closed_idx ON event_reports (status, closed_at);
