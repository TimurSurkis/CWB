CREATE TABLE event_visibility_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events ON DELETE CASCADE,
  report_id uuid REFERENCES event_reports ON DELETE SET NULL,
  actor text NOT NULL,
  action text NOT NULL CHECK (action IN ('hide', 'restore')),
  reason text CHECK (char_length(reason) <= 500),
  manual_violation boolean NOT NULL DEFAULT false,
  violation_revoked_at timestamptz,
  violation_revoked_by text,
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX event_visibility_decisions_event_idx ON event_visibility_decisions (event_id, decided_at);
