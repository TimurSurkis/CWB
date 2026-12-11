CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE TABLE cities (
  teryt text PRIMARY KEY,
  name text NOT NULL,
  boundary geometry(MultiPolygon, 4326) NOT NULL,
  datasets jsonb NOT NULL,
  CHECK (NOT ST_IsEmpty(boundary) AND ST_IsValid(boundary))
);

CREATE TABLE prg_addresses (
  city_id text NOT NULL REFERENCES cities,
  source_id text NOT NULL,
  street text NOT NULL,
  house_number text NOT NULL,
  postal_code text,
  search_text text NOT NULL,
  location geometry(Point, 4326) NOT NULL,
  PRIMARY KEY (city_id, source_id)
);

CREATE INDEX prg_addresses_location_idx ON prg_addresses USING gist (location);

CREATE TABLE venues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  city_id text NOT NULL REFERENCES cities,
  kind text NOT NULL CHECK (kind IN ('prg', 'manual', 'no_address')),
  prg_id text,
  name text,
  street text,
  house_number text,
  postal_code text,
  location geometry(Point, 4326) NOT NULL
);

CREATE TABLE publishers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL
);

CREATE TABLE publisher_sessions (
  token_hash text PRIMARY KEY,
  publisher_id uuid NOT NULL REFERENCES publishers ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_id uuid NOT NULL REFERENCES publishers,
  published_version_id uuid,
  hidden_at timestamptz,
  cancelled_at timestamptz
);

CREATE TABLE applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid REFERENCES events,
  draft_email text,
  status text NOT NULL CHECK (status IN ('draft', 'pending', 'published', 'rejected', 'withdrawn', 'expired')),
  venue_id uuid REFERENCES venues,
  content jsonb,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  draft_expires_at timestamptz,
  closed_at timestamptz,
  CHECK (ends_at > starts_at),
  CHECK ((status = 'draft') = (draft_email IS NOT NULL AND draft_expires_at IS NOT NULL)),
  CHECK ((status IN ('draft', 'pending')) =
    (content IS NOT NULL AND venue_id IS NOT NULL AND starts_at IS NOT NULL AND ends_at IS NOT NULL))
);

CREATE INDEX applications_pending_idx ON applications (created_at) WHERE status = 'pending';
CREATE INDEX applications_drafts_idx ON applications (draft_expires_at) WHERE status = 'draft';

CREATE TABLE event_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events,
  venue_id uuid NOT NULL REFERENCES venues,
  content jsonb NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (event_id, id)
);

ALTER TABLE events ADD FOREIGN KEY (id, published_version_id) REFERENCES event_versions(event_id, id);

CREATE TABLE moderation_decisions (
  application_id uuid PRIMARY KEY REFERENCES applications ON DELETE CASCADE,
  actor text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('published', 'rejected', 'withdrawn', 'expired')),
  reason text NOT NULL,
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE email_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES applications ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('confirm', 'manage')),
  token_hash text UNIQUE NOT NULL,
  activated_at timestamptz,
  revoked_at timestamptz,
  used_at timestamptz
);

CREATE UNIQUE INDEX one_active_email_link ON email_links (application_id, purpose)
  WHERE revoked_at IS NULL AND used_at IS NULL;

CREATE TABLE mail_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  link_id uuid UNIQUE REFERENCES email_links ON DELETE CASCADE,
  recipient text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('confirm', 'manage', 'published', 'rejected', 'expired')),
  details jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  sent_at timestamptz
);

CREATE INDEX mail_jobs_pending_idx ON mail_jobs (created_at) WHERE finished_at IS NULL;
CREATE INDEX mail_jobs_recipient_idx ON mail_jobs (recipient, created_at) WHERE link_id IS NOT NULL;
