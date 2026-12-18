import 'server-only';
import { changeApplication, closePendingEdit, withinPublicPeriod } from './applications';
import { db } from './db';
import { pl } from './pl';
import { queueRecoveryEntry } from './recovery-queue.mts';
import type { ActionState, EventContent } from './event-types';

type VisibilityEvent = { id: string; title: string | null; hidden_at: Date | null };

export type VisibilityVenue = {
  venue: string | null;
  street: string | null;
  house: string | null;
  postal: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
};

export async function eventsForVisibility() {
  const { rows } = await db.query<VisibilityEvent>(`
    SELECT e.id, e.hidden_at, v.content->>'title' AS title
    FROM events e JOIN event_versions v ON v.id = e.published_version_id
    WHERE ${withinPublicPeriod}
    ORDER BY v.starts_at DESC, e.id
  `);
  return rows;
}

export async function eventForVisibility(id: string, reportId: string | null) {
  const { rows: [event] } = await db.query<{
    id: string; content: EventContent; starts_at: Date; ends_at: Date;
    hidden_at: Date | null; available: boolean; report_id: string | null;
    verified: boolean; venue: string | null; street: string | null; house: string | null;
    postal: string | null; city: string | null; lat: number | null; lng: number | null;
  }>(`
    SELECT e.id, e.hidden_at, v.content, v.starts_at, v.ends_at,
      ${withinPublicPeriod} AS available,
      r.id AS report_id,
      p.verification = 'verified' AS verified,
      ven.name AS venue, ven.street, ven.house_number AS house, ven.postal_code AS postal,
      c.name AS city, ST_X(ven.location) AS lng, ST_Y(ven.location) AS lat
    FROM events e
    JOIN event_versions v ON v.id = e.published_version_id
    JOIN publishers p ON p.id = e.publisher_id
    LEFT JOIN venues ven ON ven.id = v.venue_id
    LEFT JOIN cities c ON c.teryt = ven.city_id
    LEFT JOIN event_reports r ON r.id = $2 AND r.event_id = e.id
      AND r.version_id = v.id AND r.status = 'confirmed'
    WHERE e.id = $1
  `, [id, reportId]);
  if (!event) return null;
  const venue = event.venue || event.street || event.house ? {
    venue: event.venue, street: event.street, house: event.house, postal: event.postal,
    city: event.city, lat: event.lat, lng: event.lng,
  } : null;
  return { ...event, venue };
}

export async function visibilityHistory(id: string) {
  const { rows } = await db.query<{
    id: string; action: 'hide' | 'restore'; reason: string | null;
    manual_violation: boolean; violation_revoked_at: Date | null; decided_at: Date;
  }>(`
    SELECT id, action, reason, manual_violation, violation_revoked_at, decided_at
    FROM event_visibility_decisions WHERE event_id = $1 ORDER BY decided_at DESC, id
  `, [id]);
  return rows;
}

export function changeEventVisibility(id: string, { hide, reason, reportId, actor }: {
  hide: boolean; reason: string; reportId: string | null; actor: string;
}) {
  return changeApplication<ActionState>(async client => {
    const { rows: [event] } = await client.query<{ hidden_at: Date | null; report_id: string | null }>(`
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
    const { rows: [decision] } = await client.query<{ decided_at: Date }>(`
      INSERT INTO event_visibility_decisions (event_id, report_id, actor, action, reason, manual_violation)
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING decided_at
    `, [id, reportId, actor, hide ? 'hide' : 'restore', reason || null, hide && !reportId]);
    await queueRecoveryEntry(client, {
      action: 'event.visibility', eventId: id, visible: !hide, at: decision.decided_at.toISOString(),
    });
    return {};
  });
}

export function revokeManualViolation(eventId: string, decisionId: string, actor: string) {
  return changeApplication<ActionState>(async client => {
    const { rowCount } = await client.query(`
      UPDATE event_visibility_decisions
      SET violation_revoked_at = clock_timestamp(), violation_revoked_by = $3
      WHERE event_id = $1 AND id = $2 AND manual_violation AND violation_revoked_at IS NULL
    `, [eventId, decisionId, actor]);
    return rowCount ? {} : { error: 'stale' };
  });
}
