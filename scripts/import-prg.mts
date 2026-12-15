import { readFile } from 'node:fs/promises';
import pg from 'pg';
import type { MultiPolygon } from 'geojson';

type PrgSnapshot = {
  teryt: string;
  boundary: MultiPolygon;
  addresses: { id: string; street: string; house: string; postal: string | null; x: number; y: number }[];
  datasets: {
    boundary: { source: string; version: string | null; retrievedAt: string };
    addresses: { source: string; retrievedAt: string; matched: number };
  };
};

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
const data: Partial<PrgSnapshot> = JSON.parse(await readFile(process.argv[2] ?? '.prg-kielce.json', 'utf8'));
if (data.teryt !== '2661011' || !data.addresses?.length || !data.datasets?.boundary || !data.datasets?.addresses) {
  throw new Error('Expected boundary and address data for Kielce (TERYT 2661011)');
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(2661011, 3)');
  await client.query(`
    INSERT INTO cities (teryt, name, boundary, datasets)
    VALUES ($1, 'Kielce', ST_Multi(ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON($2::jsonb), 2180), 4326)), $3)
    ON CONFLICT (teryt) DO UPDATE SET boundary = excluded.boundary, datasets = excluded.datasets
  `, [data.teryt, data.boundary, data.datasets]);
  await client.query('DELETE FROM prg_addresses WHERE city_id = $1', [data.teryt]);
  const { rowCount } = await client.query(`
    INSERT INTO prg_addresses (city_id, source_id, street, house_number, postal_code, search_text, location)
    SELECT c.teryt, a.id, street, house, postal, lower(unaccent(concat_ws(' ', street, house, postal))), location
    FROM jsonb_to_recordset($2::jsonb) a(id text, street text, house text, postal text, x double precision, y double precision)
    CROSS JOIN LATERAL (SELECT ST_Transform(ST_SetSRID(ST_MakePoint(x, y), 2180), 4326) AS location) p
    JOIN cities c ON c.teryt = $1 AND ST_Covers(c.boundary, location)
  `, [data.teryt, JSON.stringify(data.addresses)]);
  if (!rowCount) throw new Error('No address points inside Kielce; check import coordinates');
  await client.query('COMMIT');
  console.log(`Imported ${rowCount}/${data.addresses.length} address points inside the Kielce boundary`);
  console.log(data.datasets);
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  await client.end();
}
