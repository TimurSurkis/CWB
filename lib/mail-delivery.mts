import type { Pool } from 'pg';
import { dailyMailLimit } from './local-limits.mts';
import type { MailJob, MailKind, MailSendResult, MailSender, MailJobDetails } from './mail.mts';

export const maxMailAttempts = 5;
export const mailAttemptLeaseSeconds = 60;

export function mailRetryDelaySeconds(attempts: number, retryAfter?: number) {
  const base = Math.min(3600, 30 * 2 ** Math.max(attempts - 1, 0));
  const requested = Number.isFinite(retryAfter) ? Math.max(0, Math.floor(retryAfter ?? 0)) : 0;
  return Math.max(base, requested);
}

type ClaimedRow = {
  id: string;
  link_id: string | null;
  recipient: string;
  kind: MailKind;
  details: MailJobDetails;
  attempts: number;
  attempt_started_at: Date;
};

type DeliveryOptions = {
  maxAttempts?: number;
  leaseSeconds?: number;
  batchSize?: number;
  onAttempt?: (job: MailJob, result: MailSendResult) => void;
};

export type MailDeliveryReport = { processed: number; sent: number; retrying: number; failed: number };

const recoverStaleAttempts = `
  WITH stale AS (
    SELECT id, link_id, attempt_started_at, attempts
    FROM mail_jobs
    WHERE finished_at IS NULL AND attempt_started_at IS NOT NULL
      AND attempt_started_at <= clock_timestamp() - make_interval(secs => $1)
  ), activated AS (
    UPDATE email_links l SET activated_at = coalesce(l.activated_at, s.attempt_started_at)
    FROM stale s WHERE l.id = s.link_id
  ), recovered AS (
    UPDATE mail_jobs j SET
      unknown_at = coalesce(j.unknown_at, j.attempt_started_at),
      finished_at = CASE WHEN j.attempts >= $2 THEN clock_timestamp() ELSE NULL END,
      failed_at = CASE WHEN j.attempts >= $2 THEN clock_timestamp() ELSE NULL END,
      details = CASE WHEN j.attempts >= $2 THEN j.details - 'token' ELSE j.details END,
      attempt_started_at = NULL,
      available_at = CASE WHEN j.attempts >= $2 THEN j.available_at ELSE clock_timestamp() END,
      last_error = coalesce(j.last_error, 'mail attempt lease expired')
    FROM stale s WHERE j.id = s.id
    RETURNING j.id
  )
  SELECT count(*)::int AS recovered FROM recovered
`;

const invalidateDraftLinks = `
  UPDATE mail_jobs j SET details = '{}'::jsonb, finished_at = coalesce(j.finished_at, clock_timestamp())
  FROM email_links l JOIN applications a ON a.id = l.application_id
  WHERE j.link_id = l.id AND a.status = 'draft' AND a.draft_expires_at <= clock_timestamp()
`;

const invalidateLinks = `
  UPDATE mail_jobs j SET details = details - 'token', finished_at = coalesce(j.finished_at, clock_timestamp())
  FROM email_links l JOIN applications a ON a.id = l.application_id
  WHERE j.link_id = l.id AND j.details ? 'token' AND (
    l.revoked_at IS NOT NULL OR l.used_at IS NOT NULL OR
    l.activated_at + interval '1 hour' <= clock_timestamp() OR
    (l.purpose = 'confirm' AND a.status <> 'draft') OR
    (l.purpose = 'manage' AND a.status NOT IN ('pending', 'published')) OR
    (j.finished_at IS NULL AND j.created_at <= clock_timestamp() - interval '24 hours')
  )
`;

const claimJob = `
  WITH quota AS (
    SELECT greatest($1::bigint - count(*), 0) AS remaining
    FROM mail_jobs
    WHERE sent_at > clock_timestamp() - interval '24 hours'
      OR unknown_at > clock_timestamp() - interval '24 hours'
      OR (attempt_started_at IS NOT NULL AND attempt_started_at > clock_timestamp() - interval '24 hours')
  ), candidate AS (
    SELECT j.id
    FROM mail_jobs j, quota
    WHERE j.finished_at IS NULL
      AND j.attempt_started_at IS NULL
      AND j.available_at <= clock_timestamp()
      AND j.attempts < $2
      AND quota.remaining > 0
      AND (j.link_id IS NULL OR j.details ? 'token')
    ORDER BY (j.kind NOT IN ('confirm', 'manage')) DESC, j.created_at, j.id
    LIMIT 1
    FOR UPDATE OF j SKIP LOCKED
  )
  UPDATE mail_jobs j SET
    attempts = j.attempts + 1,
    attempt_started_at = clock_timestamp(),
    available_at = clock_timestamp() + make_interval(secs => $3)
  FROM candidate c WHERE j.id = c.id
  RETURNING j.id, j.link_id, j.recipient, j.kind, j.details, j.attempts, j.attempt_started_at
`;

async function claim(db: Pool, maxAttempts: number, leaseSeconds: number): Promise<MailJob | null> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(2661011, 3)');
    await client.query(recoverStaleAttempts, [leaseSeconds, maxAttempts]);
    await client.query(invalidateDraftLinks);
    await client.query(invalidateLinks);
    const { rows: [row] } = await client.query<ClaimedRow>(claimJob, [dailyMailLimit, maxAttempts, leaseSeconds]);
    await client.query('COMMIT');
    if (!row) return null;
    return {
      ...row,
      attempt_started_at: row.attempt_started_at instanceof Date
        ? row.attempt_started_at
        : new Date(row.attempt_started_at),
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

async function complete(
  db: Pool,
  job: MailJob,
  result: MailSendResult,
  maxAttempts: number,
) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    if (result.ok) {
      await client.query(`
        WITH updated AS (
          UPDATE mail_jobs SET
            finished_at = clock_timestamp(), sent_at = clock_timestamp(),
            attempt_started_at = NULL, last_error = NULL
          WHERE id = $1 AND attempts = $2 AND finished_at IS NULL
          RETURNING link_id, sent_at
        )
        UPDATE email_links l SET activated_at = coalesce(l.activated_at, u.sent_at)
        FROM updated u WHERE l.id = u.link_id
      `, [job.id, job.attempts]);
    } else {
      const finished = !result.retry || job.attempts >= maxAttempts;
      const delay = mailRetryDelaySeconds(job.attempts, result.retryAfter);
      const error = (result.error || 'mail-delivery-failed').slice(0, 120);
      if (result.unknown) {
        await client.query(`
          WITH updated AS (
            UPDATE mail_jobs SET
              finished_at = CASE WHEN $3 THEN clock_timestamp() ELSE NULL END,
              failed_at = CASE WHEN $3 THEN clock_timestamp() ELSE NULL END,
              unknown_at = coalesce(unknown_at, attempt_started_at),
              details = CASE WHEN $3 THEN details - 'token' ELSE details END,
              attempt_started_at = NULL,
              available_at = CASE WHEN $3 THEN available_at
                ELSE clock_timestamp() + make_interval(secs => $4) END,
              last_error = $5
            WHERE id = $1 AND attempts = $2 AND finished_at IS NULL
            RETURNING link_id, unknown_at
          )
          UPDATE email_links l SET activated_at = coalesce(l.activated_at, u.unknown_at)
          FROM updated u WHERE l.id = u.link_id
        `, [job.id, job.attempts, finished, delay, error]);
      } else {
        await client.query(`
          UPDATE mail_jobs SET
            finished_at = CASE WHEN $3 THEN clock_timestamp() ELSE NULL END,
            failed_at = CASE WHEN $3 THEN clock_timestamp() ELSE NULL END,
            details = CASE WHEN $3 THEN details - 'token' ELSE details END,
            attempt_started_at = NULL,
            available_at = CASE WHEN $3 THEN available_at
              ELSE clock_timestamp() + make_interval(secs => $4) END,
            last_error = $5
          WHERE id = $1 AND attempts = $2 AND finished_at IS NULL
        `, [job.id, job.attempts, finished, delay, error]);
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function deliverMail(db: Pool, send: MailSender, options: DeliveryOptions = {}): Promise<MailDeliveryReport> {
  const maxAttempts = options.maxAttempts ?? maxMailAttempts;
  const leaseSeconds = options.leaseSeconds ?? mailAttemptLeaseSeconds;
  const batchSize = options.batchSize ?? 20;
  const report: MailDeliveryReport = { processed: 0, sent: 0, retrying: 0, failed: 0 };
  for (let index = 0; index < batchSize; index += 1) {
    const job = await claim(db, maxAttempts, leaseSeconds);
    if (!job) break;
    let result: MailSendResult;
    try {
      result = await send(job);
    } catch {
      result = { ok: false, retry: true, unknown: true, error: 'sender-exception' };
    }
    await complete(db, job, result, maxAttempts);
    options.onAttempt?.(job, result);
    report.processed += 1;
    if (result.ok) report.sent += 1;
    else if (!result.retry || job.attempts >= maxAttempts) report.failed += 1;
    else report.retrying += 1;
  }
  return report;
}
