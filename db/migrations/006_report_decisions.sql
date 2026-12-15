CREATE TABLE report_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES event_reports ON DELETE CASCADE,
  actor text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('confirmed', 'rejected', 'reopened')),
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX report_decisions_report_idx ON report_decisions (report_id, decided_at);
