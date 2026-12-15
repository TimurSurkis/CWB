import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { deletePublisherById } from './publisher-deletion.mts';
import { publisherRecoveryKey, readJournal, type RecoveryJournalLine } from './recovery-journal.mts';

type Queryable = Pick<PoolClient, 'query'>;

export type RecoverySummary = {
  sessions: number;
  links: number;
  heldEmail: number;
  heldTelegram: number;
  cancelled: number;
  hidden: number;
  restored: number;
  blocks: number;
  liftedBlocks: number;
  deletions: number;
};

type BlockState = {
  publisher: string;
  blockId: string;
  events: string[];
  at: string;
  endsAt: string | null;
  liftedAt: string | null;
};

// Drops everything that could still act on behalf of the old environment and keeps
// the interrupted notifications for an operator instead of sending them automatically.
export async function holdRecoveredActivity(client: Queryable) {
  const { rows: mail } = await client.query<{
    id: string; kind: string; recipient: string; details: Record<string, unknown>;
  }>(`
    SELECT id, kind, recipient, details - 'token' AS details
    FROM mail_jobs WHERE finished_at IS NULL AND link_id IS NULL
  `);
  for (const job of mail) {
    await client.query(`
      INSERT INTO recovery_held_jobs (channel, source_id, kind, payload)
      VALUES ('email', $1, $2, $3)
    `, [job.id, job.kind, { recipient: job.recipient, details: job.details }]);
  }
  const { rows: telegram } = await client.query<{
    id: string; application_id: string | null; report_id: string | null; attempts: number;
  }>('SELECT id, application_id, report_id, attempts FROM telegram_jobs WHERE finished_at IS NULL');
  for (const job of telegram) {
    await client.query(`
      INSERT INTO recovery_held_jobs (channel, source_id, kind, payload)
      VALUES ('telegram', $1, $2, $3)
    `, [job.id, job.report_id ? 'report' : 'application', job]);
  }
  const { rowCount: sessions } = await client.query('DELETE FROM publisher_sessions');
  const { rowCount: links } = await client.query(`
    WITH revoked AS (
      UPDATE email_links SET revoked_at = coalesce(revoked_at, clock_timestamp())
      WHERE used_at IS NULL AND revoked_at IS NULL RETURNING id
    )
    UPDATE mail_jobs SET details = details - 'token', finished_at = coalesce(finished_at, clock_timestamp())
    WHERE link_id IN (SELECT id FROM revoked)
  `);
  await client.query(`
    UPDATE mail_jobs SET details = details - 'token', finished_at = coalesce(finished_at, clock_timestamp())
    WHERE finished_at IS NULL
  `);
  await client.query(`
    UPDATE telegram_jobs SET finished_at = coalesce(finished_at, clock_timestamp())
    WHERE finished_at IS NULL
  `);
  // Stateless admin cookies are signed with this value, so every old cookie stops working.
  await client.query(`
    UPDATE app_settings SET value = $1 WHERE key = 'admin_session_epoch'
  `, [randomUUID()]);
  return {
    sessions: sessions ?? 0, links: links ?? 0,
    heldEmail: mail.length, heldTelegram: telegram.length,
  };
}

export async function replayJournal(client: Queryable, path?: string) {
  const entries = await readJournal(path);
  return replayEntries(client, entries);
}

export async function replayEntries(client: Queryable, entries: RecoveryJournalLine[]) {
  const cancelled = new Map<string, string>();
  const visibility = new Map<string, { visible: boolean; at: string }>();
  const blocks = new Map<string, BlockState>();
  const deletions = new Map<string, { publisherId: string; at: string }>();

  for (const entry of entries) {
    if (entry.action === 'event.cancel') {
      cancelled.set(entry.eventId, entry.at);
    } else if (entry.action === 'event.visibility') {
      visibility.set(entry.eventId, { visible: entry.visible, at: entry.at });
    } else if (entry.action === 'publisher.block') {
      blocks.set(entry.blockId, {
        publisher: entry.publisher, blockId: entry.blockId, events: entry.events,
        at: entry.at, endsAt: entry.endsAt, liftedAt: null,
      });
    } else if (entry.action === 'publisher.unblock') {
      const block = blocks.get(entry.blockId);
      if (block) block.liftedAt = entry.at;
    } else if (entry.action === 'publisher.delete') {
      deletions.set(entry.publisher, { publisherId: entry.publisherId, at: entry.at });
    }
  }

  let cancelledCount = 0;
  for (const [eventId, at] of cancelled) {
    const { rowCount } = await client.query(
      'UPDATE events SET cancelled_at = coalesce(cancelled_at, $2) WHERE id = $1',
      [eventId, at],
    );
    cancelledCount += rowCount ?? 0;
  }
  let hiddenCount = 0;
  let restoredCount = 0;
  for (const [eventId, state] of visibility) {
    const { rowCount } = state.visible
      ? await client.query('UPDATE events SET hidden_at = NULL WHERE id = $1', [eventId])
      : await client.query('UPDATE events SET hidden_at = coalesce(hidden_at, $2) WHERE id = $1', [eventId, state.at]);
    if (state.visible) restoredCount += rowCount ?? 0;
    else hiddenCount += rowCount ?? 0;
  }

  const publishers = await publisherIndex(client);
  const now = Date.now();
  let blockCount = 0;
  let liftedCount = 0;
  for (const block of blocks.values()) {
    const publisherId = await resolvePublisher(client, publishers, block.publisher);
    await client.query(`
      INSERT INTO publisher_blocks (id, publisher_id, actor, reason, created_at, ends_at, lifted_at, lifted_by)
      VALUES ($1, $2, 'recovery', 'Odzyskane z dziennika odzyskiwania', $3, $4, $5, $6)
      ON CONFLICT (id) DO UPDATE SET
        publisher_id = excluded.publisher_id, ends_at = excluded.ends_at,
        lifted_at = excluded.lifted_at, lifted_by = excluded.lifted_by
    `, [block.blockId, publisherId, block.at, block.endsAt, block.liftedAt, block.liftedAt ? 'recovery' : null]);
    await client.query(`
      INSERT INTO publisher_block_basis (block_id, event_id)
      SELECT $1, id FROM events WHERE id = ANY($2::uuid[])
      ON CONFLICT DO NOTHING
    `, [block.blockId, block.events]);
    blockCount++;
    if (block.liftedAt) {
      liftedCount++;
      continue;
    }
    if (block.endsAt && new Date(block.endsAt).getTime() <= now) continue;
    await client.query(`
      UPDATE publishers SET verification = 'revoked' WHERE id = $1
    `, [publisherId]);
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
        SELECT id, 'recovery', 'withdrawn', $2 FROM closed
      )
      DELETE FROM venues WHERE id IN (SELECT venue_id FROM closed)
    `, [publisherId, 'Zgłoszenie zamknięte po przywróceniu blokady z dziennika odzyskiwania.']);
  }

  let deletionCount = 0;
  for (const [hash, deletion] of deletions) {
    const publisherId = publishers.byKey.get(hash)
      ?? publishers.rows.find(row => row.email && hashFor(row.email) === hash)?.id
      ?? publishers.byId.get(deletion.publisherId)?.id;
    if (!publisherId) continue;
    const result = await deletePublisherById(client, publisherId, {
      at: deletion.at,
      reason: 'Zgłoszenie zamknięte po przywróceniu wniosku o usunięcie danych z dziennika odzyskiwania.',
    });
    if (result) deletionCount++;
  }

  return {
    cancelled: cancelledCount, hidden: hiddenCount, restored: restoredCount,
    blocks: blockCount, liftedBlocks: liftedCount, deletions: deletionCount,
  };
}

function hashFor(email: string) {
  return publisherRecoveryKey(email);
}

type PublisherIndex = {
  byKey: Map<string, string>;
  byId: Map<string, { id: string; email: string | null }>;
  rows: { id: string; email: string | null }[];
};

async function publisherIndex(client: Queryable): Promise<PublisherIndex> {
  const { rows } = await client.query<{ id: string; email: string | null; recovery_key: string | null }>(
    'SELECT id, email, recovery_key FROM publishers',
  );
  const byKey = new Map<string, string>();
  const byId = new Map<string, { id: string; email: string | null }>();
  for (const row of rows) {
    byId.set(row.id, { id: row.id, email: row.email });
    if (row.recovery_key) byKey.set(row.recovery_key, row.id);
  }
  return { byKey, byId, rows };
}

async function resolvePublisher(client: Queryable, publishers: PublisherIndex, hash: string) {
  const known = publishers.byKey.get(hash)
    ?? publishers.rows.find(row => row.email && hashFor(row.email) === hash)?.id;
  if (known) return known;
  const { rows: [created] } = await client.query<{ id: string }>(`
    INSERT INTO publishers (email, recovery_key, verification) VALUES (NULL, $1, 'revoked')
    RETURNING id
  `, [hash]);
  publishers.byKey.set(hash, created.id);
  publishers.byId.set(created.id, { id: created.id, email: null });
  publishers.rows.push({ id: created.id, email: null });
  return created.id;
}
