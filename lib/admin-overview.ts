import 'server-only';
import { db } from './db';
import type { ApplicationStatus, PlaceKind } from './event-types';

export type AdminCounts = { pending: number; reports: number };

export type ModerationQueueItem = {
  id: string;
  starts_at: Date;
  title: string | null;
  organizer: string | null;
  kind: PlaceKind;
  venue: string | null;
  edit: boolean;
};

export type ModerationHistoryItem = {
  id: string;
  status: Exclude<ApplicationStatus, 'draft' | 'pending'>;
  reason: string;
  decided_at: Date;
  title: string | null;
  organizer: string | null;
  venue: string | null;
};

export function adminShortCode(id: string) {
  return `SUB-${String(parseInt(id.slice(0, 8), 16) % 10000).padStart(4, '0')}`;
}

export async function adminCounts(): Promise<AdminCounts> {
  const { rows: [row] } = await db.query<AdminCounts>(`
    SELECT
      (SELECT count(*)::int FROM applications WHERE status = 'pending') AS pending,
      (SELECT count(*)::int FROM event_reports WHERE status = 'pending') AS reports
  `);
  return row;
}

export async function moderationQueue(): Promise<ModerationQueueItem[]> {
  const { rows } = await db.query<ModerationQueueItem>(`
    SELECT a.id, a.starts_at, a.content->>'title' AS title,
      a.content->>'organizer' AS organizer, v.kind,
      coalesce(v.name, nullif(concat_ws(' ', v.street, v.house_number), '')) AS venue,
      a.event_id IS DISTINCT FROM a.id AS edit
    FROM applications a JOIN venues v ON v.id = a.venue_id
    WHERE a.status = 'pending'
    ORDER BY a.created_at, a.id
  `);
  return rows;
}

export async function moderationHistory(): Promise<ModerationHistoryItem[]> {
  const { rows } = await db.query<ModerationHistoryItem>(`
    SELECT d.application_id AS id, a.status, d.reason, d.decided_at,
      v.content->>'title' AS title, v.content->>'organizer' AS organizer,
      coalesce(vn.name, nullif(concat_ws(' ', vn.street, vn.house_number), '')) AS venue
    FROM moderation_decisions d
    JOIN applications a ON a.id = d.application_id
    LEFT JOIN events e ON e.id = a.event_id
    LEFT JOIN event_versions v ON v.id = e.published_version_id
    LEFT JOIN venues vn ON vn.id = v.venue_id
    WHERE a.status NOT IN ('draft', 'pending')
    ORDER BY d.decided_at DESC, d.application_id
    LIMIT 50
  `);
  return rows;
}
