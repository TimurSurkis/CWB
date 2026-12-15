import 'server-only';
import { changeApplication } from './applications';
import { db } from './db';
import { pl } from './pl';
import { publisherRecoveryKey } from './recovery-journal.mts';
import { queueRecoveryEntry } from './recovery-queue.mts';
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
    const { rows: [publisher] } = await client.query<{ email: string | null; recovery_key: string | null }>(`
      SELECT p.email, p.recovery_key FROM publishers p WHERE p.id = $1
        AND NOT EXISTS (SELECT FROM active_publisher_blocks WHERE publisher_id = p.id)
        AND (SELECT count(*) FROM recent_violation_events WHERE publisher_id = p.id) >= 2
    `, [id]);
    if (!publisher) return { error: 'stale' };
    const recovery = publisher.recovery_key ?? (publisher.email ? publisherRecoveryKey(publisher.email) : null);
    if (!recovery) return { error: 'stale' };

    const { rows: [block] } = await client.query<{ id: string; ends_at: Date | null; created_at: Date }>(`
      WITH started AS (
        SELECT clock_timestamp() AS at, ($4::date + 1)::timestamp AT TIME ZONE 'Europe/Warsaw' AS ends
      )
      INSERT INTO publisher_blocks (publisher_id, actor, reason, created_at, ends_at)
      SELECT $1, $2, $3, at, ends FROM started WHERE ends IS NULL OR ends > at
      RETURNING id, ends_at, created_at
    `, [id, actor, reason, through]);
    if (!block) return { error: 'blockInvalidDate' };
    await client.query(`
      INSERT INTO publisher_block_basis (block_id, event_id)
      SELECT $2, event_id FROM recent_violation_events WHERE publisher_id = $1
    `, [id, block.id]);
    await client.query(`
      UPDATE publishers SET verification = 'revoked', recovery_key = coalesce(recovery_key, $2)
      WHERE id = $1 AND verification = 'verified'
    `, [id, recovery]);
    const { rows: basis } = await client.query<{ event_id: string }>(
      'SELECT event_id FROM publisher_block_basis WHERE block_id = $1 ORDER BY event_id',
      [block.id],
    );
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
    await queueRecoveryEntry(client, {
      action: 'publisher.block', publisher: recovery, blockId: block.id,
      events: basis.map(row => row.event_id), at: block.created_at.toISOString(),
      endsAt: block.ends_at?.toISOString() ?? null,
    });
    return {};
  });
}

export function liftPublisherBlock(publisherId: string, blockId: string, actor: string) {
  return changeApplication<ActionState>(async client => {
    const { rows: [lifted] } = await client.query<{
      lifted_at: Date; email: string | null; recovery_key: string | null;
    }>(`
      WITH lifted AS (
        UPDATE publisher_blocks SET lifted_at = clock_timestamp(), lifted_by = $3
        WHERE id = $2 AND publisher_id = $1 AND id IN (SELECT id FROM active_publisher_blocks)
        RETURNING publisher_id, lifted_at
      )
      SELECT l.lifted_at, p.email, p.recovery_key FROM lifted l JOIN publishers p ON p.id = l.publisher_id
    `, [publisherId, blockId, actor]);
    if (!lifted) return { error: 'stale' };
    const recovery = lifted.recovery_key ?? (lifted.email ? publisherRecoveryKey(lifted.email) : null);
    if (!recovery) throw new Error('Cannot record a block release without a publisher recovery key');
    await queueRecoveryEntry(client, {
      action: 'publisher.unblock', publisher: recovery, blockId, at: lifted.lifted_at.toISOString(),
    });
    return {};
  });
}
