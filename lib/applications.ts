import 'server-only'
import { randomUUID } from 'node:crypto'
import { db, inTransaction } from './db'
import { hash, monthInSeconds, token } from './access'
import { createVenue } from './places'
import { textError, validateContent } from './event-input'
import { draftLimit, dailyMailLimit, reservedMail } from './local-limits.mts'
import { isAdminActor, localAdminActor } from './admin-auth.mts'
import { assertPublicAccess, publisherRecoveryKey } from './recovery-journal.mts'
import { queueRecoveryEntry } from './recovery-queue.mts'
import { pl } from './pl'
import type { PoolClient } from 'pg'
import { maxPhotos, photosOf, type EventContent } from './event-types'
import type {
	ActionState, ApplicationStatus, ErrorCode, EventDetailsRow, EventSubmission,
	FieldErrors, PlaceKind, PlaceSubmission, Point, PublicEventRow, Publisher, VenueAddress, Verification,
} from './event-types'

type LinkPurpose = 'confirm' | 'manage'
type Outcome = 'published' | 'rejected' | 'withdrawn'
type Result<T> = T | { error: ErrorCode; errors?: never } | { errors: FieldErrors; error?: never }

export function changeApplication<T>(action: (client: PoolClient) => Promise<T>): Promise<T> {
	return inTransaction(async (client) => {
		// Shares a lock with maintenance. This also serializes quota checks and parallel submissions.
		await client.query('SELECT pg_advisory_xact_lock(2661011, 3)')
		return action(client)
	})
}

async function mayRequestLink(client: PoolClient, email: string | null) {
	const {
		rows: [limits],
	} = await client.query<{ minute: string; hour: string; day: string }>(
		`
    SELECT
      count(*) FILTER (WHERE kind IN ('confirm', 'manage') AND recipient = $1
        AND created_at > now() - interval '1 minute') AS minute,
      count(*) FILTER (WHERE kind IN ('confirm', 'manage') AND recipient = $1
        AND created_at > now() - interval '1 hour') AS hour,
      count(*) FILTER (WHERE finished_at IS NULL OR sent_at > now() - interval '24 hours'
        OR unknown_at > now() - interval '24 hours') AS day
    FROM mail_jobs
    WHERE created_at > now() - interval '1 hour' OR finished_at IS NULL
      OR sent_at > now() - interval '24 hours' OR unknown_at > now() - interval '24 hours'
  `,
		[email],
	)
	return (
		Number(limits.minute) === 0 &&
		Number(limits.hour) < 5 &&
		Number(limits.day) < dailyMailLimit - reservedMail
	)
}

async function queueLink(client: PoolClient, id: string | null, email: string | null, purpose: LinkPurpose) {
	const secret = token()
	await client.query(
		`
    WITH revoked AS (
      UPDATE email_links SET revoked_at = clock_timestamp()
      WHERE application_id = $1 AND purpose = $2 AND used_at IS NULL AND revoked_at IS NULL
      RETURNING id
    )
    UPDATE mail_jobs SET details = details - 'token', finished_at = coalesce(finished_at, clock_timestamp())
    WHERE link_id IN (SELECT id FROM revoked)
  `,
		[id, purpose],
	)
	const {
		rows: [{ id: linkId }],
	} = await client.query<{ id: string }>(
		`
    INSERT INTO email_links (application_id, purpose, token_hash) VALUES ($1, $2, $3) RETURNING id
  `,
		[id, purpose, hash(secret)],
	)
	await client.query(
		`
    INSERT INTO mail_jobs (link_id, recipient, kind, details) VALUES ($1, $2, $3, $4)
  `,
		[linkId, email, purpose, { applicationId: id, token: secret }],
	)
}

async function publishIfVerified(client: PoolClient, id: string, publisherId: string) {
	const { rows: [candidate] } = await client.query(`
    SELECT 1 FROM applications a JOIN venues v ON v.id = a.venue_id
    JOIN publishers p ON p.id = $2
    WHERE a.id = $1 AND v.kind = 'prg' AND p.verification = 'verified'
  `, [id, publisherId])
	if (candidate) {
		await decideApplication(client, id, 'published', pl.moderation.defaultApproval, 'system')
	}
}

export function submitApplication(event: EventSubmission, place: PlaceSubmission, publisher: Publisher | null, email: string | null) {
	return changeApplication<{ id: string; error?: never } | { error: ErrorCode }>(async (client) => {
		const id = randomUUID()
		if (await publisherBlocked(client, publisher?.id, email)) return { error: 'publisherBlocked' }
		if (!publisher) {
			const {
				rows: [{ count }],
			} = await client.query<{ count: string }>(`
        SELECT count(*) FROM applications WHERE status = 'draft' AND draft_expires_at > clock_timestamp()
      `)
			if (Number(count) >= draftLimit) return { error: 'drafts' }
			if (!(await mayRequestLink(client, email)))
				return { error: 'mailLimit' }
		}
		if (new Date(event.endsAt) <= new Date()) return { error: 'ended' }
		const venueId = await createVenue(client, place)
		if (!venueId) return { error: 'outside' }
		const values = [
			id,
			venueId,
			event.content,
			event.startsAt,
			event.endsAt,
		]
		if (publisher) {
			await client.query(
				'INSERT INTO events (id, publisher_id) VALUES ($1, $2)',
				[id, publisher.id],
			)
			await client.query(
				`
        INSERT INTO applications (id, event_id, status, venue_id, content, starts_at, ends_at)
        VALUES ($1, $1, 'pending', $2, $3, $4, $5)
      `,
				values,
			)
			await client.query('UPDATE publishers SET last_activity_at = clock_timestamp() WHERE id = $1', [publisher.id])
			await publishIfVerified(client, id, publisher.id)
		} else {
			await client.query(
				`
        INSERT INTO applications (id, draft_email, status, venue_id, content, starts_at, ends_at, draft_expires_at)
        VALUES ($1, $6, 'draft', $2, $3, $4, $5, clock_timestamp() + interval '24 hours')
      `,
				[...values, email],
			)
			await queueLink(client, id, email, 'confirm')
		}
		return { id }
	})
}

export function submitEdit(eventId: string, event: EventSubmission, place: PlaceSubmission, publisher: Publisher, { keepPhotos = [], newPhotos = [] }: { keepPhotos?: string[]; newPhotos?: string[] } = {}) {
	return changeApplication<{ id: string; eventId: string; error?: never; errors?: never } | { error: ErrorCode; errors?: never } | { errors: FieldErrors; error?: never }>(async (client) => {
		if (await publisherBlocked(client, publisher.id)) return { error: 'publisherBlocked' }
		const {
			rows: [target],
		} = await client.query<{ id: string; content: EventContent; ends_at: Date }>(
			`
      SELECT e.id, v.content, v.ends_at
      FROM events e JOIN event_versions v ON v.id = e.published_version_id
      WHERE e.id = $1 AND e.publisher_id = $2
        AND e.cancelled_at IS NULL AND e.hidden_at IS NULL
    `,
			[eventId, publisher.id],
		)
		if (!target || new Date(target.ends_at) <= new Date()) return { error: 'stale' }
		if (new Date(event.endsAt) <= new Date()) return { error: 'ended' }
		const venueId = await createVenue(client, place)
		if (!venueId) return { error: 'outside' }
		const existing = new Set(photosOf(target.content))
		const kept = [...new Set(keepPhotos)].filter(name => existing.has(name))
		const photos = [...kept, ...newPhotos]
		if (photos.length > maxPhotos) return { errors: { photos: 'photoCount' } }
		const content: EventContent = { ...event.content, photos }
		delete content.photo
		const errors = validateContent(content)
		if (Object.keys(errors).length) return { errors }
		const id = randomUUID()
		await closePendingEdit(client, eventId, `publisher:${publisher.id}`, pl.moderation.replaced, id)
		await client.query(
			`
      INSERT INTO applications (event_id, status, venue_id, content, starts_at, ends_at, id)
      VALUES ($1, 'pending', $2, $3, $4, $5, $6)
    `,
			[eventId, venueId, content, event.startsAt, event.endsAt, id],
		)
		await client.query('UPDATE publishers SET last_activity_at = clock_timestamp() WHERE id = $1', [publisher.id])
		await publishIfVerified(client, id, publisher.id)
		return { id, eventId }
	})
}

async function publisherBlocked(client: PoolClient, publisherId?: string, email?: string | null) {
	const { rowCount } = await client.query(`
    SELECT 1 FROM active_publisher_blocks b JOIN publishers p ON p.id = b.publisher_id
    WHERE p.id = $1 OR p.email = $2
  `, [publisherId ?? null, email ?? null])
	return Boolean(rowCount)
}

export async function closePendingEdit(client: PoolClient, eventId: string, actor: string, reason: string, replacementId: string | null = null) {
	await client.query(`
    WITH pending AS MATERIALIZED (
      SELECT id, venue_id FROM applications WHERE event_id = $1 AND status = 'pending'
    ), closed AS (
      UPDATE applications a SET status = 'withdrawn', closed_at = clock_timestamp(),
        venue_id = NULL, content = NULL, starts_at = NULL, ends_at = NULL, replaced_by = $4
      FROM pending p WHERE a.id = p.id RETURNING a.id, p.venue_id
    ), decision AS (
      INSERT INTO moderation_decisions (application_id, actor, outcome, reason)
      SELECT id, $2, 'withdrawn', $3 FROM closed
    )
    DELETE FROM venues WHERE id IN (SELECT venue_id FROM closed)
  `, [eventId, actor, reason, replacementId])
}

export function cancelEvent(eventId: string, publisher: Publisher) {
	return changeApplication<ActionState>(async client => {
		const { rows: [cancelled] } = await client.query<{ cancelled_at: Date }>(`
      UPDATE events e SET cancelled_at = clock_timestamp()
      FROM event_versions v
      WHERE e.id = $1 AND e.publisher_id = $2 AND e.cancelled_at IS NULL
        AND v.id = e.published_version_id AND v.ends_at > clock_timestamp()
      RETURNING e.cancelled_at
    `, [eventId, publisher.id])
		if (!cancelled) return { error: 'stale' }
		await closePendingEdit(client, eventId, `publisher:${publisher.id}`, pl.moderation.cancelledEdit)
		await queueRecoveryEntry(client, { action: 'event.cancel', eventId, at: cancelled.cancelled_at.toISOString() })
		return {}
	})
}

export const linkLookup = `
  SELECT l.id AS link_id, l.purpose, a.id, e.publisher_id
  FROM email_links l JOIN applications a ON a.id = l.application_id
  LEFT JOIN events e ON e.id = a.event_id
  WHERE l.token_hash = $1 AND l.used_at IS NULL AND l.revoked_at IS NULL
    AND l.activated_at + interval '1 hour' > clock_timestamp()
    AND (
      (l.purpose = 'confirm' AND a.status = 'draft' AND a.draft_expires_at > clock_timestamp()
        AND NOT EXISTS (
          SELECT FROM active_publisher_blocks b JOIN publishers p ON p.id = b.publisher_id
          WHERE p.email = a.draft_email
        ))
      OR (l.purpose = 'manage' AND a.status IN ('pending', 'published'))
    )
`

export function confirmLink(value: string) {
	return changeApplication(async (client) => {
		const {
			rows: [link],
		} = await client.query<{ link_id: string; id: string; purpose: LinkPurpose; publisher_id: string | null }>(linkLookup, [hash(value)])
		if (!link) return null
		let publisherId = link.publisher_id
		if (link.purpose === 'confirm') {
			const {
				rows: [draft],
			} = await client.query<{ email: string }>(
				'SELECT draft_email AS email FROM applications WHERE id = $1',
				[link.id],
			)
			if (!draft) return null
			const recovery = publisherRecoveryKey(draft.email)
			const {
				rows: [known],
			} = await client.query<{ id: string }>(
				'SELECT id FROM publishers WHERE recovery_key = $1',
				[recovery],
			)
			let id = known?.id
			if (id) {
				await client.query('UPDATE publishers SET email = $2 WHERE id = $1', [id, draft.email])
			} else {
				const {
					rows: [created],
				} = await client.query<{ id: string }>(
					`
        INSERT INTO publishers(email, recovery_key) VALUES ($1, $2)
        ON CONFLICT (email) DO UPDATE SET recovery_key = excluded.recovery_key RETURNING id
      `,
					[draft.email, recovery],
				)
				id = created.id
			}
			publisherId = id
			await client.query(
				'INSERT INTO events (id, publisher_id) VALUES ($1, $2)',
				[link.id, publisherId],
			)
			await client.query(
				`
        UPDATE applications SET event_id = id, status = 'pending', draft_email = NULL, draft_expires_at = NULL
        WHERE id = $1
      `,
				[link.id],
			)
			await publishIfVerified(client, link.id, publisherId)
		}
		await client.query(
			'UPDATE email_links SET used_at = clock_timestamp() WHERE id = $1',
			[link.link_id],
		)
		await client.query(
			"UPDATE mail_jobs SET details = details - 'token' WHERE link_id = $1",
			[link.link_id],
		)
		const session = token()
		await client.query(
			`
      INSERT INTO publisher_sessions (token_hash, publisher_id, expires_at)
      VALUES ($1, $2, clock_timestamp() + make_interval(secs => $3))
    `,
			[hash(session), publisherId, monthInSeconds],
		)
		return { id: link.id, session }
	})
}

export function requestLink(id: string, email: string) {
	return changeApplication<ActionState>(async (client) => {
		if (!(await mayRequestLink(client, email)))
			return { error: 'mailLimit' }
		const {
			rows: [entry],
		} = await client.query<{ status: 'draft' | 'pending' | 'published'; event_id: string | null }>(
			`
      SELECT a.status, e.id AS event_id FROM applications a LEFT JOIN events e ON e.id = a.event_id
      LEFT JOIN publishers p ON p.id = e.publisher_id
      WHERE a.id = $1 AND (
        (a.status = 'draft' AND a.draft_expires_at > clock_timestamp() AND a.draft_email = $2
          AND NOT EXISTS (
            SELECT FROM active_publisher_blocks b JOIN publishers blocked ON blocked.id = b.publisher_id
            WHERE blocked.email = a.draft_email
          ))
        OR (a.status IN ('pending', 'published') AND p.email = $2)
      )
    `,
			[id, email],
		)
		if (entry)
			await queueLink(
				client,
				entry.status === 'draft' ? id : entry.event_id,
				email,
				entry.status === 'draft' ? 'confirm' : 'manage',
			)
		return { sent: true }
	})
}

export function resolveApplication(id: string, outcome: Outcome, reason: string, publisher?: Publisher, adminActor?: string) {
	const actor = publisher ? `publisher:${publisher.id}` : adminActor ?? localAdminActor
	return changeApplication(client => decideApplication(client, id, outcome, reason, actor, publisher))
}

type PendingApplication = {
	event_id: string; publisher_id: string; published_version_id: string | null;
	cancelled_at: Date | null; hidden_at: Date | null; ended: boolean; email: string | null;
	venue_id: string; venue_name: string | null; inside: boolean; content: EventContent;
}

async function decideApplication(client: PoolClient, id: string, outcome: Outcome, reason: string, actor: string, publisher?: Publisher):
	Promise<Result<{ eventId: string; error?: never; errors?: never }>> {
		const {
			rows: [entry],
		} = await client.query<PendingApplication>(
			`
      SELECT a.*, e.publisher_id, e.published_version_id, e.cancelled_at, e.hidden_at,
        p.email, a.ends_at <= clock_timestamp() AS ended,
        v.kind, v.name AS venue_name, ST_Covers(c.boundary, v.location) AS inside
      FROM applications a JOIN events e ON a.event_id = e.id JOIN publishers p ON p.id = e.publisher_id
      JOIN venues v ON v.id = a.venue_id JOIN cities c ON c.teryt = v.city_id
      WHERE a.id = $1 AND a.status = 'pending'
    `,
			[id],
		)
		if (!entry || (publisher && publisher.id !== entry.publisher_id))
			return { error: 'stale' }
		if (entry.ended && (outcome !== 'withdrawn' || !entry.published_version_id)) return { error: 'ended' }
		if (outcome === 'published') {
			if (entry.cancelled_at || entry.hidden_at) return { error: 'stale' }
			const errors = validateContent(entry.content)
			const venueError =
				entry.venue_name && textError(entry.venue_name, 120)
			if (venueError) errors.place = venueError
			if (!entry.inside) errors.place = 'outside'
			if (Object.keys(errors).length) return { errors }
			const {
				rows: [version],
			} = await client.query<{ id: string }>(
				`
        INSERT INTO event_versions (event_id, venue_id, content, starts_at, ends_at)
        SELECT event_id, venue_id, content, starts_at, ends_at FROM applications
        WHERE id = $1 AND ends_at > clock_timestamp()
        RETURNING id
      `,
				[id],
			)
			if (!version) return { error: 'ended' }
			if (entry.published_version_id) {
				await client.query(
					'UPDATE event_versions SET replaced_at = clock_timestamp() WHERE id = $1',
					[entry.published_version_id],
				)
			}
			await client.query(
				'UPDATE events SET published_version_id = $2 WHERE id = $1',
				[entry.event_id ?? id, version.id],
			)
			if (isAdminActor(actor) && !entry.published_version_id) {
				await client.query(`
          UPDATE publishers SET manual_publications = manual_publications + 1,
            verification = CASE WHEN verification = 'unverified' AND manual_publications = 4
              THEN 'verified' ELSE verification END
          WHERE id = $1
        `, [entry.publisher_id])
			}
		}
		await client.query(
			`
      UPDATE applications SET status = $2, closed_at = clock_timestamp(),
        venue_id = NULL, content = NULL, starts_at = NULL, ends_at = NULL WHERE id = $1
    `,
			[id, outcome],
		)
		if (outcome !== 'published')
			await client.query('DELETE FROM venues WHERE id = $1', [
				entry.venue_id,
			])
		await client.query(
			`
      INSERT INTO moderation_decisions (application_id, actor, outcome, reason) VALUES ($1, $2, $3, $4)
    `,
			[
				id,
				actor,
				outcome,
				reason,
			],
		)
		if (outcome !== 'withdrawn') {
			if (entry.email)
				await client.query(
					'INSERT INTO mail_jobs (recipient, kind, details) VALUES ($1, $2, $3)',
					[entry.email, outcome, { applicationId: id, eventId: entry.event_id, reason }],
				)
		} else {
			await client.query(
				`
        WITH revoked AS (
          UPDATE email_links SET revoked_at = clock_timestamp()
          WHERE application_id = $1 AND used_at IS NULL AND revoked_at IS NULL RETURNING id
        )
        UPDATE mail_jobs SET details = details - 'token', finished_at = coalesce(finished_at, clock_timestamp())
        WHERE link_id IN (SELECT id FROM revoked)
      `,
				[id],
			)
		}
		return { eventId: entry.event_id ?? id }
}

export function changePublisherVerification(id: string, verification: Exclude<Verification, 'unverified'>) {
	return changeApplication(async client => {
		const { rowCount } = await client.query(`
      UPDATE publishers SET verification = $2
      WHERE id = $1 AND verification = $3
        AND NOT EXISTS (SELECT FROM active_publisher_blocks WHERE publisher_id = $1)
    `, [id, verification, verification === 'verified' ? 'revoked' : 'verified'])
		return Boolean(rowCount)
	})
}

export const withinPublicPeriod = `
  clock_timestamp() < ((coalesce(e.cancelled_at, v.ends_at) AT TIME ZONE 'Europe/Warsaw') + interval '12 months')
    AT TIME ZONE 'Europe/Warsaw'`
export const publiclyVisible = `e.hidden_at IS NULL AND ${withinPublicPeriod}`

const publicCard = `
  SELECT e.id, e.cancelled_at, v.id AS version_id, v.content, v.starts_at, v.ends_at,
    publisher.verification = 'verified' AS verified,
    v.ends_at > clock_timestamp() AND v.starts_at <= clock_timestamp() AS ongoing,
    p.name AS venue, p.street, p.house_number AS house, p.postal_code AS postal, c.name AS city,
    ST_X(p.location) AS lng, ST_Y(p.location) AS lat
  FROM events e JOIN event_versions v ON v.id = e.published_version_id
  JOIN publishers publisher ON publisher.id = e.publisher_id
  JOIN venues p ON p.id = v.venue_id JOIN cities c ON c.teryt = p.city_id
  WHERE ${publiclyVisible}
`

export async function publicEvents() {
	await assertPublicAccess()
	const { rows } = await db.query<PublicEventRow>(`
    ${publicCard} AND e.cancelled_at IS NULL AND v.ends_at > clock_timestamp()
      AND v.starts_at < ((date_trunc('day', clock_timestamp() AT TIME ZONE 'Europe/Warsaw') + interval '30 days')
        AT TIME ZONE 'Europe/Warsaw')
    ORDER BY ongoing DESC, v.starts_at, e.id
  `)
	return rows
}

export async function publicEvent(id: string) {
	await assertPublicAccess()
	const { rows } = await db.query<PublicEventRow>(`${publicCard} AND e.id = $1`, [id])
	return rows[0]
}

export async function publicEventsByIds(ids: string[]) {
	await assertPublicAccess()
	if (!ids.length) return []
	const { rows } = await db.query<PublicEventRow>(
		`${publicCard} AND e.id = ANY($1::uuid[]) ORDER BY v.starts_at, e.id`,
		[ids],
	)
	return rows
}

export async function publicPhoto(name: string) {
	await assertPublicAccess()
	const { rows } = await db.query(
		`
    SELECT 1 FROM events e JOIN event_versions v ON v.id = e.published_version_id
    WHERE (v.content->>'photo' = $1 OR (v.content->'photos') ? $1) AND ${publiclyVisible}
    LIMIT 1
  `,
		[name],
	)
	return rows.length > 0
}

export type AdminApplication = { id: string; reason: string | null; event_id: string | null; inside: boolean | null } & (
	| (EventDetailsRow & Point & { status: 'pending'; kind: PlaceKind; ended: boolean })
	| (VenueAddress & {
		status: Exclude<ApplicationStatus, 'draft' | 'pending'>; content: null;
		starts_at: null; ends_at: null; ended: null; kind: null; lng: null; lat: null;
	})
)

export async function applicationForAdmin(id: string) {
	const { rows } = await db.query<AdminApplication>(
		`
    SELECT a.id, a.status, a.event_id, a.content, a.starts_at, a.ends_at, a.ends_at <= clock_timestamp() AS ended,
      d.reason, v.name AS venue, v.street, v.house_number AS house, v.postal_code AS postal, c.name AS city,
      v.kind, ST_X(v.location) AS lng, ST_Y(v.location) AS lat,
      EXISTS (SELECT 1 FROM cities c2 WHERE c2.teryt = v.city_id AND ST_Covers(c2.boundary, v.location)) AS inside
    FROM applications a LEFT JOIN moderation_decisions d ON d.application_id = a.id
    LEFT JOIN venues v ON v.id = a.venue_id LEFT JOIN cities c ON c.teryt = v.city_id
    WHERE a.id = $1 AND a.status <> 'draft'
  `,
		[id],
	)
	return rows[0]
}

type OwnerEvent = {
	id: string; cancelled_at: Date | null; hidden_at: Date | null; title: string | null;
	published: boolean; can_cancel: boolean | null; blocked: boolean; edit_id: string | null;
	application_id: string; status: ApplicationStatus; ended: boolean | null; reason: string | null;
}

export async function ownerEvent(id: string, publisher: Publisher) {
	const {
		rows: [entry],
	} = await db.query<OwnerEvent>(
		`
    SELECT e.id, e.cancelled_at, e.hidden_at,
      v.content->>'title' AS title, v.id IS NOT NULL AS published,
      v.ends_at > clock_timestamp() AND e.cancelled_at IS NULL AS can_cancel,
      EXISTS (SELECT FROM active_publisher_blocks WHERE publisher_id = e.publisher_id) AS blocked,
      edit.id AS edit_id,
      a.id AS application_id, a.status, a.ends_at <= clock_timestamp() AS ended,
      d.reason
    FROM events e
    LEFT JOIN event_versions v ON v.id = e.published_version_id
    LEFT JOIN LATERAL (
      SELECT id FROM applications
      WHERE event_id = e.id AND status = 'pending' ORDER BY created_at DESC LIMIT 1
    ) edit ON true
    JOIN applications a ON a.event_id = e.id
    LEFT JOIN moderation_decisions d ON d.application_id = a.id
    WHERE a.id = $1 AND e.publisher_id = $2
  `,
		[id, publisher.id],
	)
	return entry
}

type EditSource = EventDetailsRow & Point & { id: string } & (
	| { kind: 'prg'; prg_id: string }
	| { kind: Exclude<PlaceKind, 'prg'>; prg_id: null }
)

export async function editSource(id: string, publisher: Publisher) {
	const {
		rows: [entry],
	} = await db.query<EditSource>(
		`
    SELECT e.id, v.content, v.starts_at, v.ends_at,
      ven.kind, ven.prg_id, ven.name AS venue, ven.street, ven.house_number AS house,
      ven.postal_code AS postal, ST_X(ven.location) AS lng, ST_Y(ven.location) AS lat
    FROM events e
    JOIN event_versions v ON v.id = e.published_version_id
    JOIN venues ven ON ven.id = v.venue_id
    WHERE e.id = $1 AND e.publisher_id = $2
      AND e.cancelled_at IS NULL AND e.hidden_at IS NULL AND v.ends_at > clock_timestamp()
      AND NOT EXISTS (SELECT FROM active_publisher_blocks WHERE publisher_id = e.publisher_id)
  `,
		[id, publisher.id],
	)
	return entry
}

export const defaultReason = pl.moderation.defaultApproval
