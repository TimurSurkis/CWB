import 'server-only';
import { db } from './db';
import { applicationForAdmin } from './applications';
import type { AdminApplication } from './applications';
import type { ApplicationStatus, EventContent, PlaceKind } from './event-types';

export type AdminVenue = {
  venue: string | null;
  street: string | null;
  house: string | null;
  postal: string | null;
  city: string | null;
  kind: PlaceKind;
  lat: number;
  lng: number;
  inside: boolean;
};

export type AdminVersionData = {
  content: EventContent;
  starts_at: Date;
  ends_at: Date;
  venue: AdminVenue | null;
};

export type AdminApplicationDetail = {
  id: string;
  status: ApplicationStatus;
  reason: string | null;
  ended: boolean;
  isEdit: boolean;
  display: AdminVersionData | null;
  old: AdminVersionData | null;
  organizerVerified: boolean;
  manualCheck: boolean;
  outside: boolean;
};

async function versionIdByPublished(eventId: string): Promise<string | null> {
	const { rows } = await db.query<{ id: string }>(`
    SELECT published_version_id AS id FROM events WHERE id = $1
  `, [eventId]);
	return rows[0]?.id ?? null;
}

async function replacedVersionId(eventId: string): Promise<string | null> {
	const { rows } = await db.query<{ id: string }>(`
    SELECT id FROM event_versions WHERE event_id = $1 AND replaced_at IS NOT NULL
    ORDER BY replaced_at DESC LIMIT 1
  `, [eventId]);
	return rows[0]?.id ?? null;
}

async function versionData(versionId: string): Promise<AdminVersionData | null> {
	const { rows } = await db.query<{
		content: EventContent; starts_at: Date; ends_at: Date;
		name: string | null; street: string | null; house_number: string | null;
		postal_code: string | null; city: string | null; kind: PlaceKind;
		lat: number; lng: number; inside: boolean;
	}>(`
    SELECT v.content, v.starts_at, v.ends_at,
      ven.name, ven.street, ven.house_number, ven.postal_code, c.name AS city, ven.kind,
      ST_X(ven.location) AS lng, ST_Y(ven.location) AS lat,
      EXISTS (SELECT 1 FROM cities c2 WHERE c2.teryt = ven.city_id AND ST_Covers(c2.boundary, ven.location)) AS inside
    FROM event_versions v
    LEFT JOIN venues ven ON ven.id = v.venue_id
    LEFT JOIN cities c ON c.teryt = ven.city_id
    WHERE v.id = $1
  `, [versionId]);
	const row = rows[0];
	if (!row) return null;
	return {
		content: row.content,
		starts_at: row.starts_at,
		ends_at: row.ends_at,
		venue: row.name || row.street || row.house_number ? {
			venue: row.name,
			street: row.street,
			house: row.house_number,
			postal: row.postal_code,
			city: row.city,
			kind: row.kind,
			lat: row.lat,
			lng: row.lng,
			inside: row.inside,
		} : null,
	};
}

async function currentVersionData(eventId: string): Promise<AdminVersionData | null> {
	const versionId = await versionIdByPublished(eventId);
	if (!versionId) return null;
	return versionData(versionId);
}

async function publisherVerified(eventId: string): Promise<boolean> {
	const { rows } = await db.query<{ verified: string }>(`
    SELECT p.verification AS verified FROM events e JOIN publishers p ON p.id = e.publisher_id
    WHERE e.id = $1
  `, [eventId]);
	return rows[0]?.verified === 'verified';
}

function venueFromRow(row: AdminApplication): AdminVenue | null {
	if (!row.venue && !row.street && !row.house) return null;
	return {
		venue: row.venue,
		street: row.street,
		house: row.house,
		postal: row.postal ?? null,
		city: row.city,
		kind: row.kind as PlaceKind,
		lat: row.lat as number,
		lng: row.lng as number,
		inside: row.inside ?? true,
	};
}

export async function applicationDetail(id: string): Promise<AdminApplicationDetail | null> {
	const row = await applicationForAdmin(id);
	if (!row) return null;
	const isEdit = Boolean(row.event_id && row.event_id !== id);
	const eventId = row.event_id ?? id;
	let display: AdminVersionData | null = null;
	if (row.content) {
		if (!(row.starts_at instanceof Date) || !(row.ends_at instanceof Date)) {
			throw new Error('invalid application times');
		}
		display = {
			content: row.content,
			starts_at: row.starts_at,
			ends_at: row.ends_at,
			venue: venueFromRow(row),
		};
	} else {
		display = await currentVersionData(eventId);
	}
	let old: AdminVersionData | null = null;
	if (isEdit) {
		const oldId = row.status === 'published'
			? await replacedVersionId(eventId)
			: await versionIdByPublished(eventId);
		if (oldId) old = await versionData(oldId);
	}
	const organizerVerified = await publisherVerified(eventId);
	const manualCheck = display?.venue ? display.venue.kind !== 'prg' : false;
	const outside = display?.venue ? !display.venue.inside : false;
	return {
		id: row.id,
		status: row.status,
		reason: row.reason,
		ended: Boolean(row.ended),
		isEdit,
		display,
		old,
		organizerVerified,
		manualCheck,
		outside,
	};
}
