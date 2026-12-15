CREATE TABLE telegram_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid UNIQUE REFERENCES applications ON DELETE CASCADE,
  report_id uuid UNIQUE REFERENCES event_reports ON DELETE CASCADE,
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  delivered_at timestamptz,
  CHECK (num_nonnulls(application_id, report_id) = 1)
);

CREATE INDEX telegram_jobs_ready_idx ON telegram_jobs (available_at, id) WHERE finished_at IS NULL;

CREATE FUNCTION queue_application_telegram() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'pending' AND EXISTS (SELECT FROM applications WHERE id = NEW.id AND status = 'pending') THEN
    INSERT INTO telegram_jobs (application_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER application_telegram
AFTER INSERT OR UPDATE OF status ON applications DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION queue_application_telegram();

CREATE FUNCTION queue_report_telegram() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO telegram_jobs (report_id) VALUES (NEW.id);
  RETURN NULL;
END;
$$;

CREATE TRIGGER report_telegram AFTER INSERT ON event_reports
FOR EACH ROW EXECUTE FUNCTION queue_report_telegram();

ALTER TABLE applications ADD COLUMN replaced_by uuid
  REFERENCES applications ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED;
