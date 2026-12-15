import pg from 'pg';

const email = process.argv[2]?.trim();
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
if (!email) {
  console.error('Usage: npm run delete:publisher -- <email>');
  process.exit(1);
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query('BEGIN');
  await db.query('SELECT pg_advisory_xact_lock(2661011, 3)');
  const { rows: [publisher] } = await db.query<{ id: string }>(
    'SELECT id FROM publishers WHERE lower(email) = lower($1)',
    [email],
  );
  if (!publisher) {
    await db.query('ROLLBACK');
    console.error('No publisher with this email');
    process.exitCode = 1;
  } else {    const { rowCount: sessions } = await db.query('DELETE FROM publisher_sessions WHERE publisher_id = $1', [publisher.id]);
    const { rowCount: links } = await db.query(`
      WITH revoked AS (
        UPDATE email_links l SET revoked_at = clock_timestamp()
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
    await db.query(`
      UPDATE mail_jobs SET details = '{}'::jsonb, finished_at = coalesce(finished_at, clock_timestamp())
      WHERE recipient = $1 AND finished_at IS NULL
    `, [email]);
    const { rowCount: closed } = await db.query(`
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
    `, [publisher.id, 'Zgłoszenie zamknięte na wniosek o usunięcie danych publikującego.']);
    await db.query('UPDATE events SET hidden_at = coalesce(hidden_at, clock_timestamp()) WHERE publisher_id = $1', [publisher.id]);
    await db.query(`
      UPDATE publishers SET email = NULL, verification = 'unverified', manual_publications = 0,
        deletion_requested_at = coalesce(deletion_requested_at, clock_timestamp())
      WHERE id = $1
    `, [publisher.id]);
    await db.query(`
      DELETE FROM event_reports r USING events e
      WHERE r.event_id = e.id AND e.publisher_id = $1 AND r.status <> 'pending'
        AND NOT EXISTS (
          SELECT FROM publisher_block_basis b JOIN active_publisher_blocks a ON a.id = b.block_id
          WHERE b.event_id = r.event_id
        )
    `, [publisher.id]);
    await db.query(`
      UPDATE event_reports r SET comment = NULL, version_id = NULL
      FROM events e WHERE r.event_id = e.id AND e.publisher_id = $1 AND r.status = 'confirmed'
    `, [publisher.id]);
    await db.query(`
      UPDATE events e SET published_version_id = NULL
      FROM event_versions v
      WHERE v.id = e.published_version_id AND e.publisher_id = $1
        AND NOT EXISTS (SELECT FROM event_reports r WHERE r.version_id = v.id AND r.status = 'pending')
    `, [publisher.id]);
    const { rowCount: versions } = await db.query(`
      DELETE FROM event_versions v USING events e
      WHERE v.event_id = e.id AND e.publisher_id = $1
        AND NOT EXISTS (SELECT FROM event_reports r WHERE r.version_id = v.id AND r.status = 'pending')
    `, [publisher.id]);
    await db.query(`
      DELETE FROM venues v
      WHERE NOT EXISTS (SELECT FROM applications a WHERE a.venue_id = v.id)
        AND NOT EXISTS (SELECT FROM event_versions ev WHERE ev.venue_id = v.id)
    `);
    await db.query('COMMIT');
    console.log(JSON.stringify({ deleted: true, sessions, links, closed, versions }));
  }
} catch (error) {
  await db.query('ROLLBACK').catch(() => {});
  throw error;
} finally {
  await db.end();
}
