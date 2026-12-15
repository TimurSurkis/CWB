import 'server-only';
import { changeApplication, closePendingEdit, withinPublicPeriod } from './applications';
import { db } from './db';
import { pl } from './pl';

export async function eventsForVisibility() {
  const { rows } = await db.query(`
    SELECT e.id, e.hidden_at, v.content->>'title' AS title
    FROM events e JOIN event_versions v ON v.id = e.published_version_id
    WHERE ${withinPublicPeriod}
    ORDER BY v.starts_at DESC, e.id
  `);
  return rows;
}

export async function eventForVisibility(id, reportId) {
  const { rows: [event] } = await db.query(`
    SELECT e.id, e.hidden_at, v.content->>'title' AS title, ${withinPublicPeriod} AS available,
      r.id AS report_id
    FROM events e JOIN event_versions v ON v.id = e.published_version_id
    LEFT JOIN event_reports r ON r.id = $2 AND r.event_id = e.id
      AND r.version_id = v.id AND r.status = 'confirmed'
    WHERE e.id = $1
  `, [id, reportId]);
  return event;
}

export async function visibilityHistory(id) {
  const { rows } = await db.query(`
    SELECT id, action, reason, manual_violation, violation_revoked_at
    FROM event_visibility_decisions WHERE event_id = $1 ORDER BY decided_at DESC, id
  `, [id]);
  return rows;
}

export function changeEventVisibility(id, { hide, reason, reportId, actor }) {
  return changeApplication(async client => {
    const { rows: [event] } = await client.query(`
      SELECT e.hidden_at, r.id AS report_id
      FROM events e JOIN event_versions v ON v.id = e.published_version_id
      LEFT JOIN event_reports r ON r.id = $2 AND r.event_id = e.id
        AND r.version_id = v.id AND r.status = 'confirmed'
      WHERE e.id = $1 AND ${withinPublicPeriod}
    `, [id, reportId]);
    if (!event || hide === Boolean(event.hidden_at) || (reportId && !event.report_id)) {
      return { error: 'stale' };
    }
    await client.query(`
      UPDATE events SET hidden_at = CASE WHEN $2 THEN clock_timestamp() ELSE NULL END WHERE id = $1
    `, [id, hide]);
    if (hide) await closePendingEdit(client, id, actor, pl.moderation.hiddenEdit);
    await client.query(`
      INSERT INTO event_visibility_decisions (event_id, report_id, actor, action, reason, manual_violation)
      VALUES ($1, $2, $3, $4, $5, $6)
    `, [id, reportId, actor, hide ? 'hide' : 'restore', reason || null, hide && !reportId]);
    return {};
  });
}

export function revokeManualViolation(eventId, decisionId, actor) {
  return changeApplication(async client => {
    const { rowCount } = await client.query(`
      UPDATE event_visibility_decisions
      SET violation_revoked_at = clock_timestamp(), violation_revoked_by = $3
      WHERE event_id = $1 AND id = $2 AND manual_violation AND violation_revoked_at IS NULL
    `, [eventId, decisionId, actor]);
    return rowCount ? {} : { error: 'stale' };
  });
}
