import 'server-only';
import { changeApplication } from './applications';
import { db } from './db';
import { pl } from './pl';
import type { ActionState, Verification } from './event-types';

export async function publishersForModeration() {
  const { rows } = await db.query<{
    id: string; email: string | null; verification: Verification;
    block_id: string | null; ends_at: Date | null; violations: number;
  }>(`
    SELECT p.id, p.email, p.verification, b.id AS block_id, b.ends_at,
      (SELECT count(*)::int FROM recent_violation_events WHERE publisher_id = p.id) AS violations
    FROM publishers p LEFT JOIN active_publisher_blocks b ON b.publisher_id = p.id
    WHERE p.verification <> 'unverified' OR b.id IS NOT NULL
      OR EXISTS (SELECT FROM recent_violation_events WHERE publisher_id = p.id)
    ORDER BY p.email
  `);
  return rows;
}

export function blockPublisher(id: string, reason: string, through: string | null, actor: string) {
  return changeApplication<ActionState>(async client => {
    const { rows: [publisher] } = await client.query<{ email: string | null }>(`
      SELECT p.email FROM publishers p WHERE p.id = $1
        AND NOT EXISTS (SELECT FROM active_publisher_blocks WHERE publisher_id = p.id)
        AND (SELECT count(*) FROM recent_violation_events WHERE publisher_id = p.id) >= 2
    `, [id]);
    if (!publisher) return { error: 'stale' };

    const { rows: [block] } = await client.query<{ id: string; ends_at: Date | null }>(`
      WITH started AS (
        SELECT clock_timestamp() AS at, ($4::date + 1)::timestamp AT TIME ZONE 'Europe/Warsaw' AS ends
      )
      INSERT INTO publisher_blocks (publisher_id, actor, reason, created_at, ends_at)
      SELECT $1, $2, $3, at, ends FROM started WHERE ends IS NULL OR ends > at
      RETURNING id, ends_at
    `, [id, actor, reason, through]);
    if (!block) return { error: 'blockInvalidDate' };
    await client.query(`
      INSERT INTO publisher_block_basis (block_id, event_id)
      SELECT $2, event_id FROM recent_violation_events WHERE publisher_id = $1
    `, [id, block.id]);
    await client.query(`
      UPDATE publishers SET verification = 'revoked' WHERE id = $1 AND verification = 'verified'
    `, [id]);
    await client.query(`
      WITH pending AS MATERIALIZED (
        SELECT a.id, a.venue_id FROM applications a JOIN events e ON e.id = a.event_id
        WHERE e.publisher_id = $1 AND a.status = 'pending'
      ), closed AS (
        UPDATE applications a SET status = 'withdrawn', closed_at = clock_timestamp(),
          venue_id = NULL, content = NULL, starts_at = NULL, ends_at = NULL
        FROM pending p WHERE a.id = p.id RETURNING a.id, p.venue_id
      ), decisions AS (
        INSERT INTO moderation_decisions (application_id, actor, outcome, reason)
        SELECT id, $2, 'withdrawn', $3 FROM closed
      )
      DELETE FROM venues WHERE id IN (SELECT venue_id FROM closed)
    `, [id, actor, pl.moderation.blockClosed]);
    if (publisher.email)
      await client.query(`
        INSERT INTO mail_jobs (recipient, kind, details) VALUES ($1, 'blocked', $2)
      `, [publisher.email, { blockId: block.id, endsAt: block.ends_at, reason }]);
    return {};
  });
}

export function liftPublisherBlock(publisherId: string, blockId: string, actor: string) {
  return changeApplication<ActionState>(async client => {
    const { rowCount } = await client.query(`
      UPDATE publisher_blocks SET lifted_at = clock_timestamp(), lifted_by = $3
      WHERE id = $2 AND publisher_id = $1 AND id IN (SELECT id FROM active_publisher_blocks)
    `, [publisherId, blockId, actor]);
    return rowCount ? {} : { error: 'stale' };
  });
}
