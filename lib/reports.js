import 'server-only';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { changeApplication, publiclyVisible } from './applications';
import { db } from './db';

export function reportVisitorKey(requestHeaders) {
  const secret = process.env.REPORT_RATE_SECRET;
  // Direct local development has no trusted proxy. Use one shared bucket.
  if (!secret && process.env.NODE_ENV === 'development') return 'local-development';
  if (!secret || secret.length < 32) return null;
  const ip = requestHeaders.get('x-real-ip')?.trim();
  const family = ip && isIP(ip);
  if (!family) return null;
  const normalized = family === 6 ? new URL(`http://[${ip}]`).hostname : ip;
  return createHmac('sha256', secret).update(normalized).digest('hex');
}

export function createReport(eventId, versionId, reason, comment, visitorKey) {
  return changeApplication(async client => {
    const { rows: [event] } = await client.query(`
      SELECT seen.id IS NOT NULL AND (
        seen.id = v.id OR seen.replaced_at > clock_timestamp() - interval '24 hours'
      ) AS reportable
      FROM events e JOIN event_versions v ON v.id = e.published_version_id
      LEFT JOIN event_versions seen ON seen.event_id = e.id AND seen.id = $2
      WHERE e.id = $1 AND ${publiclyVisible}
    `, [eventId, versionId]);
    if (!event) return { error: 'reportUnavailable' };
    if (!event.reportable) return { error: 'reportStale' };

    const { rows: [{ count }] } = await client.query(`
      SELECT count(*)::int AS count FROM report_rate_entries
      WHERE visitor_key = $1 AND expires_at > clock_timestamp()
    `, [visitorKey]);
    if (count >= 5) return { error: 'reportLimit' };

    await client.query(`
      INSERT INTO event_reports (event_id, version_id, reason, comment)
      VALUES ($1, $2, $3, $4)
    `, [eventId, versionId, reason, comment || null]);
    await client.query(`
      INSERT INTO report_rate_entries (visitor_key, expires_at)
      VALUES ($1, clock_timestamp() + interval '1 hour')
    `, [visitorKey]);
    return { sent: true };
  });
}

export async function reportQueue() {
  const { rows } = await db.query(`
    SELECT r.id, r.status, v.content->>'title' AS title
    FROM event_reports r LEFT JOIN event_versions v ON v.id = r.version_id
    ORDER BY (r.status = 'pending') DESC, r.created_at DESC, r.id
  `);
  return rows;
}

export async function reportForAdmin(id) {
  const { rows: [report] } = await db.query(`
    SELECT r.*, r.created_at > clock_timestamp() - interval '90 days' AS reviewable,
      v.content, v.starts_at, v.ends_at, p.name AS venue, p.street,
      r.version_id = e.published_version_id AND e.hidden_at IS NULL AS can_hide,
      p.house_number AS house, p.postal_code AS postal, c.name AS city,
      (
        SELECT count(*)::int FROM recent_violation_events WHERE publisher_id = e.publisher_id
      ) AS violation_count,
      ARRAY(
        SELECT outcome FROM report_decisions d WHERE d.report_id = r.id ORDER BY d.decided_at, d.id
      ) AS decisions
    FROM event_reports r
    LEFT JOIN events e ON e.id = r.event_id
    LEFT JOIN event_versions v ON v.id = r.version_id
    LEFT JOIN venues p ON p.id = v.venue_id LEFT JOIN cities c ON c.teryt = p.city_id
    WHERE r.id = $1
  `, [id]);
  return report;
}

export function decideReport(id, outcome, expectedStatus, actor) {
  return changeApplication(async client => {
    const { rowCount } = await client.query(`
      UPDATE event_reports SET
        status = CASE WHEN $2 = 'reopened' THEN 'pending' ELSE $2 END,
        closed_at = CASE WHEN $2 = 'reopened' THEN NULL ELSE clock_timestamp() END
      WHERE id = $1 AND status = $3
        AND ($3 = 'confirmed' OR created_at > clock_timestamp() - interval '90 days')
    `, [id, outcome, expectedStatus]);
    if (!rowCount) return { error: 'stale' };

    await client.query(`
      INSERT INTO report_decisions (report_id, actor, outcome) VALUES ($1, $2, $3)
    `, [id, actor, outcome]);
    return {};
  });
}
