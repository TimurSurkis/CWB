-- Written in the same transaction as the action. Entries are kept even after
-- copying so a database backup can still recover unsent records.
CREATE TABLE recovery_journal_queue (
  sequence bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id uuid NOT NULL UNIQUE,
  entry jsonb NOT NULL,
  copied_at timestamptz,
  CHECK (jsonb_typeof(entry) = 'object'),
  CHECK (entry->>'id' = id::text)
);

CREATE INDEX recovery_journal_queue_pending_idx
  ON recovery_journal_queue (sequence) WHERE copied_at IS NULL;
