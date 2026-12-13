import 'server-only'
import { randomUUID } from 'node:crypto'
import { db, inTransaction } from './db'
import { hash, monthInSeconds, token } from './access'
import { createVenue } from './places'
import { textError, validateContent } from './event-input'
import { draftLimit, dailyMailLimit, reservedMail } from './local-limits.mjs'
import { pl } from './pl'

function changeApplication(action) {
	return inTransaction(async (client) => {
		// Shares a lock with maintenance. This also serializes quota checks and parallel submissions.
		await client.query('SELECT pg_advisory_xact_lock(2661011, 3)')
		return action(client)
	})
}

async function mayRequestLink(client, email) {
	const {
		rows: [limits],
	} = await client.query(
		`
    SELECT
      count(*) FILTER (WHERE kind IN ('confirm', 'manage') AND recipient = $1
        AND created_at > now() - interval '1 minute') AS minute,
      count(*) FILTER (WHERE kind IN ('confirm', 'manage') AND recipient = $1
        AND created_at > now() - interval '1 hour') AS hour,
      count(*) FILTER (WHERE finished_at IS NULL OR sent_at > now() - interval '24 hours') AS day
    FROM mail_jobs
    WHERE created_at > now() - interval '1 hour' OR finished_at IS NULL OR sent_at > now() - interval '24 hours'
  `,
		[email],
	)
	return (
		Number(limits.minute) === 0 &&
		Number(limits.hour) < 5 &&
		Number(limits.day) < dailyMailLimit - reservedMail
	)
}

async function queueLink(client, id, email, purpose) {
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
	} = await client.query(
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

export function submitApplication(event, place, publisher, email) {
	return changeApplication(async (client) => {
		const id = randomUUID()
		if (!publisher) {
			const {
				rows: [{ count }],
			} = await client.query(`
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

export const linkLookup = `
  SELECT l.id AS link_id, l.purpose, a.id, e.publisher_id
  FROM email_links l JOIN applications a ON a.id = l.application_id
  LEFT JOIN events e ON e.id = a.event_id
  WHERE l.token_hash = $1 AND l.used_at IS NULL AND l.revoked_at IS NULL
    AND l.activated_at + interval '1 hour' > clock_timestamp()
    AND (
      (l.purpose = 'confirm' AND a.status = 'draft' AND a.draft_expires_at > clock_timestamp())
      OR (l.purpose = 'manage' AND a.status IN ('pending', 'published'))
    )
`

export function confirmLink(value) {
	return changeApplication(async (client) => {
		const {
			rows: [link],
		} = await client.query(linkLookup, [hash(value)])
		if (!link) return null
		let publisherId = link.publisher_id
		if (link.purpose === 'confirm') {
			const {
				rows: [{ id }],
			} = await client.query(
				`
        INSERT INTO publishers(email) SELECT draft_email FROM applications WHERE id = $1
        ON CONFLICT (email) DO UPDATE SET email = excluded.email RETURNING id
      `,
				[link.id],
			)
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

export function requestLink(id, email) {
	return changeApplication(async (client) => {
		if (!(await mayRequestLink(client, email)))
			return { error: 'mailLimit' }
		const {
			rows: [entry],
		} = await client.query(
			`
      SELECT a.status FROM applications a LEFT JOIN events e ON e.id = a.event_id
      LEFT JOIN publishers p ON p.id = e.publisher_id
      WHERE a.id = $1 AND (
        (a.status = 'draft' AND a.draft_expires_at > clock_timestamp() AND a.draft_email = $2)
        OR (a.status IN ('pending', 'published') AND p.email = $2)
      )
    `,
			[id, email],
		)
		if (entry)
			await queueLink(
				client,
				id,
				email,
				entry.status === 'draft' ? 'confirm' : 'manage',
			)
		return { sent: true }
	})
}

export function resolveApplication(id, outcome, reason, publisher) {
	return changeApplication(async (client) => {
		const {
			rows: [entry],
		} = await client.query(
			`
      SELECT a.*, e.publisher_id, p.email, a.ends_at <= clock_timestamp() AS ended,
        v.kind, v.name AS venue_name, ST_Covers(c.boundary, v.location) AS inside
      FROM applications a JOIN events e ON a.event_id = e.id JOIN publishers p ON p.id = e.publisher_id
      JOIN venues v ON v.id = a.venue_id JOIN cities c ON c.teryt = v.city_id
      WHERE a.id = $1 AND a.status = 'pending'
    `,
			[id],
		)
		if (!entry || (publisher && publisher.id !== entry.publisher_id))
			return { error: 'stale' }
		if (entry.ended) return { error: 'ended' }
		if (outcome === 'published') {
			const errors = validateContent(entry.content)
			const venueError =
				entry.venue_name && textError(entry.venue_name, 120)
			if (venueError) errors.place = venueError
			if (!entry.inside) errors.place = 'outside'
			if (Object.keys(errors).length) return { errors }
			const {
				rows: [version],
			} = await client.query(
				`
        INSERT INTO event_versions (event_id, venue_id, content, starts_at, ends_at)
        SELECT event_id, venue_id, content, starts_at, ends_at FROM applications
        WHERE id = $1 AND ends_at > clock_timestamp()
        RETURNING id
      `,
				[id],
			)
			if (!version) return { error: 'ended' }
			await client.query(
				'UPDATE events SET published_version_id = $2 WHERE id = $1',
				[id, version.id],
			)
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
				publisher ? `publisher:${publisher.id}` : 'local-admin',
				outcome,
				reason,
			],
		)
		if (outcome !== 'withdrawn') {
			await client.query(
				'INSERT INTO mail_jobs (recipient, kind, details) VALUES ($1, $2, $3)',
				[entry.email, outcome, { applicationId: id, reason }],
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
		return {}
	})
}

const publiclyVisible = `e.hidden_at IS NULL AND
  clock_timestamp() < ((coalesce(e.cancelled_at, v.ends_at) AT TIME ZONE 'Europe/Warsaw') + interval '12 months')
    AT TIME ZONE 'Europe/Warsaw'`

const publicCard = `
  SELECT e.id, e.cancelled_at, v.content, v.starts_at, v.ends_at,
    v.ends_at > clock_timestamp() AND v.starts_at <= clock_timestamp() AS ongoing,
    p.name AS venue, p.street, p.house_number AS house, p.postal_code AS postal, c.name AS city,
    ST_X(p.location) AS lng, ST_Y(p.location) AS lat
  FROM events e JOIN event_versions v ON v.id = e.published_version_id
  JOIN venues p ON p.id = v.venue_id JOIN cities c ON c.teryt = p.city_id
  WHERE ${publiclyVisible}
`

export async function publicEvents() {
	const { rows } = await db.query(`
    ${publicCard} AND e.cancelled_at IS NULL AND v.ends_at > clock_timestamp()
      AND v.starts_at < ((date_trunc('day', clock_timestamp() AT TIME ZONE 'Europe/Warsaw') + interval '30 days')
        AT TIME ZONE 'Europe/Warsaw')
    ORDER BY ongoing DESC, v.starts_at, e.id
  `)
	return rows
}

export async function publicEvent(id) {
	const { rows } = await db.query(`${publicCard} AND e.id = $1`, [id])
	return rows[0]
}

export async function publicEventsByIds(ids) {
	if (!ids.length) return []
	const { rows } = await db.query(
		`${publicCard} AND e.id = ANY($1::uuid[]) ORDER BY v.starts_at, e.id`,
		[ids],
	)
	return rows
}

export async function publicPhoto(name) {
	const { rows } = await db.query(
		`
    SELECT 1 FROM events e JOIN event_versions v ON v.id = e.published_version_id
    WHERE v.content->>'photo' = $1 AND ${publiclyVisible}
    LIMIT 1
  `,
		[name],
	)
	return rows.length > 0
}

export async function applicationForAdmin(id) {
	const { rows } = await db.query(
		`
    SELECT a.id, a.status, a.content, a.starts_at, a.ends_at, a.ends_at <= clock_timestamp() AS ended,
      d.reason, v.name AS venue, v.street, v.house_number AS house, v.postal_code AS postal, c.name AS city,
      v.kind, ST_X(v.location) AS lng, ST_Y(v.location) AS lat
    FROM applications a LEFT JOIN moderation_decisions d ON d.application_id = a.id
    LEFT JOIN venues v ON v.id = a.venue_id LEFT JOIN cities c ON c.teryt = v.city_id
    WHERE a.id = $1 AND a.status <> 'draft'
  `,
		[id],
	)
	return rows[0]
}

export async function ownerApplication(id, publisher) {
	const { rows } = await db.query(
		`
    SELECT a.id, a.status, a.ends_at <= clock_timestamp() AS ended, d.reason
    FROM applications a JOIN events e ON e.id = a.event_id
    LEFT JOIN moderation_decisions d ON d.application_id = a.id
    WHERE a.id = $1 AND e.publisher_id = $2
  `,
		[id, publisher.id],
	)
	return rows[0]
}

export const defaultReason = pl.moderation.defaultApproval
