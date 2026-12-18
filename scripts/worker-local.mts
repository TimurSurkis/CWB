import { readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import pg from 'pg';
import { dailyMailLimit } from '../lib/local-limits.mts';
import { deliverMail } from '../lib/mail-delivery.mts';
import { mailSender } from '../lib/mail.mts';
import { photoName } from '../lib/photo-names.mts';
import { pl } from '../lib/pl.ts';
import { copyQueuedRecoveryEntries } from '../lib/recovery-copy.mts';
import { deliverTelegram, telegramSender } from './telegram.mts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
db.on('error', error => console.error('Local worker database connection lost', 'code' in error ? error.code : error.name));
let sendTelegram: ReturnType<typeof telegramSender>;
try {
  sendTelegram = telegramSender(process.env);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Invalid Telegram configuration');
  sendTelegram = null;
}
let sendMail: ReturnType<typeof mailSender>;
try {
  sendMail = mailSender(process.env);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Invalid email configuration');
  sendMail = null;
}
const photosDir = process.env.PHOTOS_DIR || join(process.cwd(), 'data', 'photos');
const controller = new AbortController();
process.once('SIGTERM', () => controller.abort());
process.once('SIGINT', () => controller.abort());
let lastPhotoSweep = 0;
let lastStatus = '';
let lastStatusAt = 0;

async function logStatus() {
  const { rows: [status] } = await db.query<{
    letters: number; notices: number; sent: number; used: number; failed: number; stuck: number;
    telegram: number; telegram_retrying: number; pending: number;
  }>(`
    SELECT
      count(*) FILTER (WHERE finished_at IS NULL AND kind IN ('confirm', 'manage'))::int AS letters,
      count(*) FILTER (WHERE finished_at IS NULL AND kind NOT IN ('confirm', 'manage'))::int AS notices,
      count(*) FILTER (WHERE sent_at > clock_timestamp() - interval '24 hours')::int AS sent,
      count(*) FILTER (
        WHERE sent_at > clock_timestamp() - interval '24 hours'
          OR unknown_at > clock_timestamp() - interval '24 hours'
          OR (attempt_started_at IS NOT NULL AND attempt_started_at > clock_timestamp() - interval '24 hours')
      )::int AS used,
      count(*) FILTER (WHERE failed_at > clock_timestamp() - interval '24 hours')::int AS failed,
      count(*) FILTER (WHERE finished_at IS NULL AND created_at <= clock_timestamp() - interval '1 hour')::int AS stuck,
      (SELECT count(*)::int FROM telegram_jobs WHERE finished_at IS NULL) AS telegram,
      (SELECT count(*)::int FROM telegram_jobs WHERE finished_at IS NULL AND attempts > 0) AS telegram_retrying,
      (SELECT count(*)::int FROM applications WHERE status = 'pending') AS pending
    FROM mail_jobs
  `);
  const metrics = {
    letters: status.letters, notices: status.notices, sent: status.sent,
    pendingApplications: status.pending, telegram: status.telegram, telegramRetrying: status.telegram_retrying,
    mailLimitReached: status.used >= dailyMailLimit, stuckMail: status.stuck, failedMail: status.failed,
  };
  const serialized = JSON.stringify(metrics);
  if (serialized === lastStatus) return;
  lastStatus = serialized;
  const failed = status.stuck > 0 || status.failed > 0 || status.telegram_retrying > 0 || status.used >= dailyMailLimit;
  (failed ? console.warn : console.log)(JSON.stringify({ at: new Date().toISOString(), event: 'worker.status', ...metrics }));
}

async function sweepPhotos() {
  const { rows } = await db.query<{ name: string | null }>(`
    SELECT content->>'photo' AS name FROM applications WHERE content ? 'photo'
    UNION
    SELECT jsonb_array_elements_text(content->'photos') AS name FROM applications
      WHERE jsonb_typeof(content->'photos') = 'array'
    UNION
    SELECT content->>'photo' FROM event_versions WHERE content ? 'photo'
    UNION
    SELECT jsonb_array_elements_text(content->'photos') FROM event_versions
      WHERE jsonb_typeof(content->'photos') = 'array'
  `);
  const used = new Set(rows.map(row => row.name).filter(Boolean));
  let names;
  try {
    names = await readdir(photosDir);
  } catch {
    return;
  }
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const name of names) {
    if (!photoName.test(name) || used.has(name)) continue;
    const path = join(photosDir, name);
    try {
      const info = await stat(path);
      if (info.mtimeMs < cutoff) await unlink(path);
    } catch {
      // The file may have been removed by another process.
    }
  }
}

async function tick() {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(2661011, 3)');
    await client.query('DELETE FROM report_rate_entries WHERE expires_at <= clock_timestamp()');
    await client.query(`
      UPDATE mail_jobs j SET details = '{}'::jsonb, finished_at = coalesce(j.finished_at, clock_timestamp())
      FROM email_links l JOIN applications a ON a.id = l.application_id
      WHERE j.link_id = l.id AND a.status = 'draft' AND a.draft_expires_at <= now()
    `);
    await client.query(`
      WITH drafts AS (
        DELETE FROM applications WHERE status = 'draft' AND draft_expires_at <= now()
        RETURNING venue_id
      )
      DELETE FROM venues WHERE id IN (SELECT venue_id FROM drafts)
    `);
    await client.query(`
      WITH expired AS MATERIALIZED (
        SELECT id, venue_id, event_id FROM applications WHERE status = 'pending' AND ends_at <= clock_timestamp()
      ), closed AS (
        UPDATE applications a SET status = 'expired', closed_at = clock_timestamp(),
          venue_id = NULL, content = NULL, starts_at = NULL, ends_at = NULL
        FROM expired x WHERE x.id = a.id RETURNING a.id, x.venue_id, x.event_id
      ), decision AS (
        INSERT INTO moderation_decisions (application_id, actor, outcome, reason)
        SELECT id, 'system', 'expired', $1::text FROM closed
        RETURNING application_id, reason
      ), mail AS (
        INSERT INTO mail_jobs (recipient, kind, details)
        SELECT p.email, 'expired', jsonb_build_object('applicationId', x.id, 'eventId', x.event_id, 'reason', d.reason)
        FROM closed x JOIN decision d ON d.application_id = x.id
        JOIN events e ON e.id = x.event_id JOIN publishers p ON p.id = e.publisher_id
      )
      DELETE FROM venues WHERE id IN (SELECT venue_id FROM closed)
    `, [pl.moderation.expired]);
    await client.query(`
      UPDATE mail_jobs j SET details = details - 'token', finished_at = coalesce(j.finished_at, clock_timestamp())
      FROM email_links l JOIN applications a ON a.id = l.application_id
      WHERE j.link_id = l.id AND j.details ? 'token' AND (
        l.revoked_at IS NOT NULL OR l.used_at IS NOT NULL OR
        l.activated_at + interval '1 hour' <= clock_timestamp() OR
        (l.purpose = 'confirm' AND a.status <> 'draft') OR
        (l.purpose = 'manage' AND a.status NOT IN ('pending', 'published')) OR
        (j.finished_at IS NULL AND j.created_at <= clock_timestamp() - interval '24 hours')
      )
    `);
    await client.query('DELETE FROM publisher_sessions WHERE expires_at <= clock_timestamp()');
    await client.query("DELETE FROM mail_jobs WHERE finished_at < now() - interval '7 days'");
    await client.query(`
      DELETE FROM email_links l WHERE NOT EXISTS (SELECT FROM mail_jobs j WHERE j.link_id = l.id)
    `);
    await client.query(`
      WITH old AS (
        DELETE FROM applications
        WHERE status IN ('rejected', 'withdrawn', 'expired') AND closed_at <= now() - interval '90 days'
        RETURNING event_id
      )
      DELETE FROM events WHERE id IN (SELECT event_id FROM old) AND published_version_id IS NULL
    `);
    // Reports without a decision close after 90 days as unreviewed and stop holding materials.
    await client.query(`
      WITH closed AS (
        UPDATE event_reports SET status = 'unreviewed', closed_at = clock_timestamp(),
          comment = NULL, event_id = NULL, version_id = NULL, reason = NULL
        WHERE status = 'pending' AND created_at <= clock_timestamp() - interval '90 days'
        RETURNING id
      )
      UPDATE telegram_jobs SET finished_at = coalesce(finished_at, clock_timestamp())
      WHERE report_id IN (SELECT id FROM closed) AND finished_at IS NULL
    `);
    await client.query(`
      DELETE FROM event_reports
      WHERE status IN ('rejected', 'unreviewed') AND closed_at <= clock_timestamp() - interval '90 days'
    `);
    // A confirmed report keeps only the violation record: event, reason, dates and decisions.
    await client.query(`
      UPDATE event_reports SET comment = NULL, version_id = NULL
      WHERE status = 'confirmed' AND closed_at <= clock_timestamp() - interval '90 days'
        AND (comment IS NOT NULL OR version_id IS NOT NULL)
    `);
    await client.query(`
      DELETE FROM event_reports r
      WHERE r.status = 'confirmed' AND r.closed_at <= clock_timestamp() - interval '12 months'
        AND NOT EXISTS (
          SELECT FROM publisher_block_basis b JOIN active_publisher_blocks a ON a.id = b.block_id
          WHERE b.event_id = r.event_id
        )
    `);
    // A publisher with a confirmed deletion request keeps only open reviews and active block records.
    await client.query(`
      DELETE FROM event_reports r USING events e JOIN publishers p ON p.id = e.publisher_id
      WHERE r.event_id = e.id AND p.deletion_requested_at IS NOT NULL AND r.status <> 'pending'
        AND NOT EXISTS (
          SELECT FROM publisher_block_basis b JOIN active_publisher_blocks a ON a.id = b.block_id
          WHERE b.event_id = r.event_id
        )
    `);
    await client.query(`
      UPDATE event_reports r SET comment = NULL, version_id = NULL
      FROM events e JOIN publishers p ON p.id = e.publisher_id
      WHERE r.event_id = e.id AND p.deletion_requested_at IS NOT NULL AND r.status = 'confirmed'
    `);
    await client.query(`
      UPDATE events e SET hidden_at = coalesce(hidden_at, clock_timestamp())
      FROM publishers p WHERE p.id = e.publisher_id AND p.deletion_requested_at IS NOT NULL
    `);
    await client.query(`
      UPDATE events e SET published_version_id = NULL
      FROM publishers p, event_versions v
      WHERE p.id = e.publisher_id AND p.deletion_requested_at IS NOT NULL
        AND v.id = e.published_version_id
        AND NOT EXISTS (SELECT FROM event_reports r WHERE r.version_id = v.id AND r.status = 'pending')
    `);
    await client.query(`
      DELETE FROM event_versions v USING events e JOIN publishers p ON p.id = e.publisher_id
      WHERE v.event_id = e.id AND p.deletion_requested_at IS NOT NULL
        AND NOT EXISTS (SELECT FROM event_reports r WHERE r.version_id = v.id AND r.status = 'pending')
    `);
    // A card past its public period no longer points at the version unless an open review still needs it.
    await client.query(`
      UPDATE events e SET published_version_id = NULL
      FROM event_versions v
      WHERE v.id = e.published_version_id
        AND NOT (clock_timestamp() < ((coalesce(e.cancelled_at, v.ends_at) AT TIME ZONE 'Europe/Warsaw')
          + interval '12 months') AT TIME ZONE 'Europe/Warsaw')
        AND NOT EXISTS (SELECT FROM event_reports r WHERE r.version_id = v.id)
    `);
    await client.query(`
      DELETE FROM event_versions v
      USING events e
      WHERE v.event_id = e.id
        AND NOT EXISTS (SELECT FROM events p WHERE p.published_version_id = v.id)
        AND NOT EXISTS (SELECT FROM event_reports r WHERE r.version_id = v.id)
        AND (
          (v.replaced_at IS NOT NULL AND v.replaced_at <= clock_timestamp() - interval '24 hours')
          OR NOT (clock_timestamp() < ((coalesce(e.cancelled_at, v.ends_at) AT TIME ZONE 'Europe/Warsaw')
            + interval '12 months') AT TIME ZONE 'Europe/Warsaw')
        )
    `);
    await client.query(`
      DELETE FROM venues v
      WHERE NOT EXISTS (SELECT FROM applications a WHERE a.venue_id = v.id)
        AND NOT EXISTS (SELECT FROM event_versions ev WHERE ev.venue_id = v.id)
    `);
    // An inactive publisher loses the email once nothing keeps it: cards, open applications,
    // open reviews, counted violations or a current block.
    await client.query(`
      UPDATE publishers p SET email = NULL
      WHERE p.email IS NOT NULL AND p.last_activity_at <= clock_timestamp() - interval '12 months'
        AND NOT EXISTS (
          SELECT FROM events e JOIN event_versions v ON v.id = e.published_version_id
          WHERE e.publisher_id = p.id AND clock_timestamp() < ((coalesce(e.cancelled_at, v.ends_at)
            AT TIME ZONE 'Europe/Warsaw') + interval '12 months') AT TIME ZONE 'Europe/Warsaw'
        )
        AND NOT EXISTS (
          SELECT FROM applications a JOIN events e ON e.id = a.event_id
          WHERE e.publisher_id = p.id AND a.status IN ('draft', 'pending')
        )
        AND NOT EXISTS (
          SELECT FROM event_reports r JOIN events e ON e.id = r.event_id
          WHERE e.publisher_id = p.id AND r.status = 'pending'
        )
        AND NOT EXISTS (SELECT FROM recent_violation_events where publisher_id = p.id)
        AND NOT EXISTS (SELECT FROM active_publisher_blocks b WHERE b.publisher_id = p.id)
    `);
    await client.query(`
      DELETE FROM publisher_sessions s USING publishers p
      WHERE p.id = s.publisher_id AND p.email IS NULL
    `);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function copyRecoveryJournal() {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(2661011, 3)');
    await copyQueuedRecoveryEntries(client);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

console.log('Background worker started');
try {
  while (!controller.signal.aborted) {
    try {
      await copyRecoveryJournal();
    } catch (error) {
      console.error('Recovery journal copy failed', error instanceof Error ? error.message : 'unknown error');
    }
    try {
      await tick();
    } catch (error) {
      console.error('Local worker tick failed', error);
    }
    if (sendMail) {
      try {
        await deliverMail(db, sendMail, {
          onAttempt(job, result) {
            if (!result.ok) console.warn(JSON.stringify({
              at: new Date().toISOString(), event: 'worker.mail', jobId: job.id, kind: job.kind,
              attempt: job.attempts, retry: result.retry, unknown: Boolean(result.unknown),
              error: result.error ?? 'unknown',
            }));
          },
        });
      } catch (error) {
        console.error('Mail queue processing failed', error instanceof Error && 'code' in error ? error.code : undefined);
      }
    }
    if (sendTelegram) {
      try {
        await deliverTelegram(db, sendTelegram);
      } catch (error) {
        console.error('Telegram queue processing failed', error instanceof Error && 'code' in error ? error.code : undefined);
      }
    }
    try {
      await wait(2000, undefined, { signal: controller.signal });
    } catch (error) {
      if (!(error instanceof Error) || error.name !== 'AbortError') throw error;
    }
    if (Date.now() - lastPhotoSweep > 5 * 60 * 1000) {
      lastPhotoSweep = Date.now();
      try {
        await sweepPhotos();
      } catch (error) {
        console.error('Photo sweep failed', error);
      }
    }
    if (Date.now() - lastStatusAt > 30 * 1000) {
      lastStatusAt = Date.now();
      try {
        await logStatus();
      } catch (error) {
        console.error('Worker status log failed', error instanceof Error && 'code' in error ? error.code : undefined);
      }
    }
  }
} finally {
  await db.end();
}
