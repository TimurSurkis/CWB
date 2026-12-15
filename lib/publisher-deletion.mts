import type { PoolClient } from 'pg';
import { publisherRecoveryKey } from './recovery-journal.mts';

type Queryable = Pick<PoolClient, 'query'>;

export type PublisherDeletionResult = {
  sessions: number | null;
  links: number | null;
  closed: number | null;
  versions: number | null;
};

// Applies a confirmed publisher deletion inside an existing transaction. It is
// idempotent so a restored backup can be processed again before access is opened.
export async function deletePublisherById(
  client: Queryable,
  publisherId: string,
  options: { at?: string | null; reason?: string } = {},
): Promise<PublisherDeletionResult | null> {
  const at = options.at ?? null;
  const reason = options.reason ?? 'Zgłoszenie zamknięte na wniosek o usunięcie danych publikującego.';
  const { rows: [publisher] } = await client.query<{ id: string; email: string | null }>(
    'SELECT id, email FROM publishers WHERE id = $1',
    [publisherId],
  );
  if (!publisher) return null;
  const recovery = publisher.email ? publisherRecoveryKey(publisher.email) : null;

  const { rowCount: sessions } = await client.query(
    'DELETE FROM publisher_sessions WHERE publisher_id = $1',
    [publisher.id],
  );
  const { rowCount: links } = await client.query(`
    WITH revoked AS (
      UPDATE email_links l SET revoked_at = coalesce(l.revoked_at, clock_timestamp())
      WHERE l.used_at IS NULL AND l.revoked_at IS NULL
        AND l.application_id IN (
          SELECT a.id FROM applications a JOIN events e ON e.id = a.event_id
          WHERE e.publisher_id = $1
        )
      RETURNING l.id
    )
    UPDATE mail_jobs SET details = details - 'token', finished_at = coalesce(finished_at, clock_timestamp())
    WHERE link_id IN (SELECT id FROM revoked)
  `, [publisher.id]);
  if (publisher.email) {
    await client.query(`
      UPDATE mail_jobs SET details = '{}'::jsonb, finished_at = coalesce(finished_at, clock_timestamp())
      WHERE lower(recipient) = lower($1) AND finished_at IS NULL
    `, [publisher.email]);
    await client.query(`
      DELETE FROM recovery_held_jobs
      WHERE channel = 'email' AND lower(payload->>'recipient') = lower($1)
    `, [publisher.email]);
  }
  const { rowCount: closed } = await client.query(`
    WITH pending AS MATERIALIZED (
      SELECT a.id, a.venue_id FROM applications a JOIN events e ON e.id = a.event_id
      WHERE e.publisher_id = $1 AND a.status = 'pending'
    ), closed AS (
      UPDATE applications a SET status = 'withdrawn', closed_at = clock_timestamp(),
        venue_id = NULL, content = NULL, starts_at = NULL, ends_at = NULL
      FROM pending p WHERE a.id = p.id RETURNING a.id, p.venue_id
    ), decisions AS (
      INSERT INTO moderation_decisions (application_id, actor, outcome, reason)
      SELECT id, 'system', 'withdrawn', $2 FROM closed
    )
    DELETE FROM venues WHERE id IN (SELECT venue_id FROM closed)
  `, [publisher.id, reason]);
  await client.query(`
    UPDATE events SET hidden_at = coalesce(hidden_at, coalesce($2::timestamptz, clock_timestamp()))
    WHERE publisher_id = $1
  `, [publisher.id, at]);
  await client.query(`
    UPDATE publishers SET email = NULL, verification = 'unverified', manual_publications = 0,
      recovery_key = coalesce($2, recovery_key),
      deletion_requested_at = coalesce(deletion_requested_at, coalesce($3::timestamptz, clock_timestamp()))
    WHERE id = $1
  `, [publisher.id, recovery, at]);
  await client.query(`
    DELETE FROM event_reports r USING events e
    WHERE r.event_id = e.id AND e.publisher_id = $1 AND r.status <> 'pending'
      AND NOT EXISTS (
        SELECT FROM publisher_block_basis b JOIN active_publisher_blocks a ON a.id = b.block_id
        WHERE b.event_id = r.event_id
      )
  `, [publisher.id]);
  await client.query(`
    UPDATE event_reports r SET comment = NULL, version_id = NULL
    FROM events e WHERE r.event_id = e.id AND e.publisher_id = $1 AND r.status = 'confirmed'
  `, [publisher.id]);
  await client.query(`
    UPDATE events e SET published_version_id = NULL
    FROM event_versions v
    WHERE v.id = e.published_version_id AND e.publisher_id = $1
      AND NOT EXISTS (SELECT FROM event_reports r WHERE r.version_id = v.id AND r.status = 'pending')
  `, [publisher.id]);
  const { rowCount: versions } = await client.query(`
    DELETE FROM event_versions v USING events e
    WHERE v.event_id = e.id AND e.publisher_id = $1
      AND NOT EXISTS (SELECT FROM event_reports r WHERE r.version_id = v.id AND r.status = 'pending')
  `, [publisher.id]);
  await client.query(`
    DELETE FROM venues v
    WHERE NOT EXISTS (SELECT FROM applications a WHERE a.venue_id = v.id)
      AND NOT EXISTS (SELECT FROM event_versions ev WHERE ev.venue_id = v.id)
  `);
  return { sessions, links, closed, versions };
}
