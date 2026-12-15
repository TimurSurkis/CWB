import { access } from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';
import type { EventContent } from '../lib/event-types.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const photosDir = process.env.PHOTOS_DIR || join(process.cwd(), 'data', 'photos');

const seeds = [
  {
    id: '5f0f3c28-6d0a-4c1e-9a3e-1b1e0d7a3c01',
    version: '5f0f3c28-6d0a-4c1e-9a3e-1b1e0d7a3c02',
    email: 'demo@example.test',
    title: 'Zwiedzanie Pałacu Biskupów Krakowskich',
    description: 'Oprowadzanie po wnętrzach pałacu i ogrodzie włoskim. Zbiórka przy wejściu od placu Zamkowego.',
    organizer: 'Muzeum Narodowe w Kielcach',
    category: 'kultura',
    price: 'paid',
    amount: '20.00',
    photo: 'palac-biskupow-krakowskich.jpg',
    demoKey: 'photo',
    street: 'plac Zamkowy',
    house: '1',
    starts: '1 day 12 hours',
    ends: '1 day 14 hours',
  },
  {
    id: '5f0f3c28-6d0a-4c1e-9a3e-1b1e0d7a3c11',
    version: '5f0f3c28-6d0a-4c1e-9a3e-1b1e0d7a3c12',
    email: 'demo@example.test',
    title: 'Koncert kolęd przy świecach',
    description: 'Kameralny koncert chóru. Wstęp wolny, liczba miejsc ograniczona.',
    organizer: 'Chór Kameralny z Kielc',
    category: 'koncerty',
    price: 'free',
    amount: null,
    photo: null,
    demoKey: 'without-photo',
    street: 'Henryka Sienkiewicza',
    house: '25',
    starts: '3 days 19 hours',
    ends: '3 days 20 hours 30 minutes',
  },
] satisfies (EventContent & {
  id: string; version: string; email: string; demoKey: string;
  street: string; house: string; starts: string; ends: string;
})[];

for (const { photo } of seeds) {
  if (!photo) continue;
  const path = join(photosDir, photo);
  await access(path).catch(() => {
    throw new Error(`Missing demo photo ${path}`);
  });
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(2661011, 3)');
  await client.query(`
    CREATE TEMP TABLE demo_events ON COMMIT DROP AS
    SELECT DISTINCT e.id FROM events e
    LEFT JOIN event_versions v ON v.event_id = e.id
    WHERE v.content->>'demoKey' IN ('photo', 'without-photo')
       OR v.content->>'title' = 'Spacer po Kielcach — przykład'
  `);
  await client.query(`
    CREATE TEMP TABLE demo_venues ON COMMIT DROP AS
    SELECT DISTINCT venue_id AS id FROM applications
    WHERE event_id IN (SELECT id FROM demo_events) AND venue_id IS NOT NULL
  `);
  await client.query('UPDATE events SET published_version_id = NULL WHERE id IN (SELECT id FROM demo_events)');
  await client.query('DELETE FROM event_reports WHERE event_id IN (SELECT id FROM demo_events)');
  await client.query('DELETE FROM event_versions WHERE event_id IN (SELECT id FROM demo_events)');
  await client.query('DELETE FROM applications WHERE event_id IN (SELECT id FROM demo_events)');
  await client.query('DELETE FROM events WHERE id IN (SELECT id FROM demo_events)');
  await client.query('DELETE FROM venues WHERE id IN (SELECT id FROM demo_venues)');

  const { rows: [publisher] } = await client.query<{ id: string }>(`
    INSERT INTO publishers (email) VALUES ('demo@example.test')
    ON CONFLICT (email) DO UPDATE SET email = excluded.email RETURNING id
  `);

  for (const seed of seeds) {
    const { rows: [venue] } = await client.query<{ id: string }>(`
      INSERT INTO venues (city_id, kind, prg_id, street, house_number, postal_code, location)
      SELECT a.city_id, 'prg', a.source_id, a.street, a.house_number, a.postal_code, a.location
      FROM prg_addresses a JOIN cities c ON c.teryt = a.city_id
      WHERE a.city_id = '2661011' AND a.street = $1 AND a.house_number = $2
        AND ST_Covers(c.boundary, a.location)
      RETURNING id
    `, [seed.street, seed.house]);
    if (!venue) throw new Error(`No PRG address ${seed.street} ${seed.house}`);

    await client.query('INSERT INTO events (id, publisher_id) VALUES ($1, $2)', [seed.id, publisher.id]);
    await client.query(`
      INSERT INTO event_versions (id, event_id, venue_id, content, starts_at, ends_at)
      VALUES ($1, $2, $3, $4,
        (date_trunc('day', clock_timestamp() AT TIME ZONE 'Europe/Warsaw') + $5::interval) AT TIME ZONE 'Europe/Warsaw',
        (date_trunc('day', clock_timestamp() AT TIME ZONE 'Europe/Warsaw') + $6::interval) AT TIME ZONE 'Europe/Warsaw')
    `, [seed.version, seed.id, venue.id, {
      title: seed.title, description: seed.description, organizer: seed.organizer,
      category: seed.category, url: '', price: seed.price, amount: seed.amount,
      photo: seed.photo, demoKey: seed.demoKey,
    }, seed.starts, seed.ends]);
    await client.query('UPDATE events SET published_version_id = $2 WHERE id = $1', [seed.id, seed.version]);
    await client.query(`
      INSERT INTO applications (id, event_id, status, closed_at)
      VALUES ($1, $1, 'published', clock_timestamp())
    `, [seed.id]);
    await client.query(`
      INSERT INTO moderation_decisions (application_id, actor, outcome, reason)
      VALUES ($1, 'demo-seed', 'published', 'Wydarzenie demonstracyjne')
    `, [seed.id]);
  }

  await client.query('COMMIT');
  console.log(`Demo data ready: ${seeds.length} published events`);
  for (const seed of seeds) console.log(`- ${seed.title}: /wydarzenia/${seed.id}`);
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  await client.end();
}
