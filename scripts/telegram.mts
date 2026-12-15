import type { Pool } from 'pg';

const maxAttempts = 4;

type TelegramJob = { id: string; application_id: string | null; report_id: string | null; attempts: number };
type SendResult = { ok: boolean; retry?: boolean; retryAfter?: number };
type SendTelegram = (job: TelegramJob) => Promise<SendResult>;
type TelegramResponse = { ok?: boolean; parameters?: { retry_after?: number } };

export function telegramSender({ TELEGRAM_BOT_TOKEN: token, TELEGRAM_CHAT_ID: chatId, TELEGRAM_APP_URL: url }: NodeJS.ProcessEnv): SendTelegram | null {
  if (!token || !chatId || !url) return null;
  const origin = new URL(url);
  if (origin.protocol !== 'https:' || origin.username || origin.password) {
    throw new Error('TELEGRAM_APP_URL must be an HTTPS address');
  }
  return async job => {
    const report = Boolean(job.report_id);
    const path = report ? `zgloszenia/${job.report_id}` : `powiadomienia/${job.application_id}`;
    const label = report ? 'Nowe zgłoszenie nadużycia' : 'Wydarzenie czeka na moderację';
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: `${label}\n${new URL(`/admin/${path}`, origin)}`,
        link_preview_options: { is_disabled: true },
      }),
      signal: AbortSignal.timeout(8000),
    });
    const result: TelegramResponse | null = await response.json().catch(() => null);
    return {
      ok: response.ok && result?.ok === true,
      retry: (response.ok && !result) || response.status === 429 || response.status >= 500,
      retryAfter: Number(result?.parameters?.retry_after) || 0,
    };
  };
}

export async function deliverTelegram(db: Pick<Pool, 'query'>, send: SendTelegram) {
  // Persist the attempt before sending. If the process stops, a lease delays the next try.
  await db.query(`
    UPDATE telegram_jobs SET finished_at = clock_timestamp()
    WHERE finished_at IS NULL AND attempts >= $1 AND available_at <= clock_timestamp()
  `, [maxAttempts]);
  const { rows: [job] } = await db.query<TelegramJob>(`
    WITH next AS (
      SELECT id FROM telegram_jobs WHERE finished_at IS NULL AND attempts < $1
        AND available_at <= clock_timestamp()
      ORDER BY available_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    UPDATE telegram_jobs j SET attempts = attempts + 1, available_at = clock_timestamp() + interval '30 seconds'
    FROM next WHERE j.id = next.id RETURNING j.id, j.application_id, j.report_id, j.attempts
  `, [maxAttempts]);
  if (!job) return;

  let result: SendResult;
  try {
    result = await send(job);
  } catch {
    result = { ok: false, retry: true };
  }
  const finished = result.ok || !result.retry || job.attempts >= maxAttempts;
  const delay = Math.max(15 * 2 ** (job.attempts - 1), result.retryAfter || 0);
  await db.query(`
    UPDATE telegram_jobs SET
      finished_at = CASE WHEN $3 THEN clock_timestamp() END,
      delivered_at = CASE WHEN $4 THEN clock_timestamp() END,
      available_at = CASE WHEN $3 THEN available_at ELSE clock_timestamp() + make_interval(secs => $5) END
    WHERE id = $1 AND attempts = $2 AND finished_at IS NULL
  `, [job.id, job.attempts, finished, result.ok, delay]);
}
