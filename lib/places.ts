import 'server-only';
import { readText, textError } from './event-input';
import { db } from './db';
import type { PoolClient } from 'pg';
import type { AddressSuggestion, ErrorCode, PlaceSubmission, Point } from './event-types';

export const city = '2661011';

export function readPlace(data: FormData): PlaceSubmission | { error: ErrorCode } {
  const kind = readText(data, 'kind');
  if (kind === 'prg') {
    const sourceId = readText(data, 'sourceId');
    return sourceId && sourceId.length <= 200 ? { kind, sourceId } : { error: 'place' };
  }
  if (kind !== 'manual' && kind !== 'no_address') return { error: 'place' };
  const name = readText(data, 'venue');
  const street = readText(data, 'street');
  const house = kind === 'manual' ? readText(data, 'house') : '';
  const postal = readText(data, 'postal');
  const lng = Number(readText(data, 'lng'));
  const lat = Number(readText(data, 'lat'));
  const error = textError(name, 120, kind === 'no_address') ||
    textError(street, 120, kind === 'manual') || textError(house, 25, kind === 'manual');
  if (error) return { error };
  if (postal && !/^\d{2}-\d{3}$/.test(postal)) return { error: 'postal' };
  if (data.get('confirmed') !== 'on' || !readText(data, 'lng') || !readText(data, 'lat') ||
      !Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 90) {
    return { error: 'place' };
  }
  return { kind, name: name || null, street: street || null, house: house || null, postal: postal || null, lng, lat };
}

export async function createVenue(client: PoolClient, place: PlaceSubmission) {
  if (place.kind === 'prg') {
    const { rows } = await client.query<{ id: string }>(`
      INSERT INTO venues (city_id, kind, prg_id, street, house_number, postal_code, location)
      SELECT a.city_id, 'prg', a.source_id, a.street, a.house_number, a.postal_code, a.location
      FROM prg_addresses a JOIN cities c ON c.teryt = a.city_id
      WHERE a.city_id = $1 AND a.source_id = $2 AND ST_Covers(c.boundary, a.location)
      RETURNING id
    `, [city, place.sourceId]);
    return rows[0]?.id;
  }
  const { rows } = await client.query<{ id: string }>(`
    INSERT INTO venues (city_id, kind, name, street, house_number, postal_code, location)
    SELECT teryt, $2, $3, $4, $5, $6, point
    FROM cities CROSS JOIN LATERAL (SELECT ST_SetSRID(ST_MakePoint($7, $8), 4326) AS point) p
    WHERE teryt = $1 AND ST_Covers(boundary, point)
    RETURNING id
  `, [city, place.kind, place.name, place.street, place.house, place.postal, place.lng, place.lat]);
  return rows[0]?.id;
}

export async function findAddresses(query: string, point?: Point) {
  const select = `SELECT source_id AS id, street, house_number AS house, postal_code AS postal,
    ST_X(location) AS lng, ST_Y(location) AS lat FROM prg_addresses WHERE city_id = $1`;
  if (point) {
    const { rows } = await db.query<AddressSuggestion>(`${select} ORDER BY location <-> ST_SetSRID(ST_MakePoint($2, $3), 4326) LIMIT 5`,
      [city, point.lng, point.lat]);
    return rows;
  }
  const words = query.match(/[\p{L}\p{N}/-]+/gu);
  if (!words?.length) return [];
  const { rows } = await db.query<AddressSuggestion>(`
    ${select}
    AND NOT EXISTS (
      SELECT FROM unnest($2::text[]) word WHERE strpos(search_text, lower(unaccent(word))) = 0
    )
    ORDER BY street, length(house_number), house_number LIMIT 10
  `, [city, words]);
  return rows;
}
