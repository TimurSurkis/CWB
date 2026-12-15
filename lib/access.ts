import 'server-only';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { db } from './db';
import type { Publisher } from './event-types';

export const publisherCookie = 'cwb_publisher';
export const adminCookie = 'cwb_admin';
export const monthInSeconds = 30 * 24 * 60 * 60;
export const adminAge = 8 * 60 * 60;
export const token = () => randomBytes(32).toString('base64url');
export const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export const isToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
export const isId = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);

export function cookieOptions(maxAge: number) {
  return { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', maxAge };
}

export async function publisherSession() {
  const value = (await cookies()).get(publisherCookie)?.value;
  if (!value || !isToken(value)) return null;
  const { rows } = await db.query<Publisher>(`
    SELECT p.id FROM publisher_sessions s JOIN publishers p ON p.id = s.publisher_id
    WHERE s.token_hash = $1 AND s.expires_at > clock_timestamp()
  `, [hash(value)]);
  return rows[0] ?? null;
}

function localPassword() {
  const password = process.env.LOCAL_ADMIN_PASSWORD;
  return process.env.NODE_ENV === 'development' && password && password.length >= 24 ? password : null;
}

export function localAdminEnabled() {
  return Boolean(localPassword());
}

function signAdmin(value: string, password: string, epoch: string) {
  return createHmac('sha256', password).update(`cwb-admin:${epoch}:${value}`).digest('hex');
}

async function adminSessionEpoch() {
  const { rows } = await db.query<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = 'admin_session_epoch'",
  );
  return rows[0]?.value ?? 'initial';
}

export async function createAdminSession(password: string) {
  const expected = localPassword();
  if (!expected || !timingSafeEqual(Buffer.from(hash(password)), Buffer.from(hash(expected)))) return null;
  const expires = Date.now() + adminAge * 1000;
  const value = `${expires}.${token()}`;
  return `${value}.${signAdmin(value, expected, await adminSessionEpoch())}`;
}

export async function isAdmin() {
  const password = localPassword();
  if (!password) return false;
  const value = (await cookies()).get(adminCookie)?.value ?? '';
  if (!/^\d{13}\.[A-Za-z0-9_-]{43}\.[0-9a-f]{64}$/.test(value)) return false;
  const [expires, nonce, signature] = value.split('.');
  return Number(expires) > Date.now() &&
    timingSafeEqual(Buffer.from(signature), Buffer.from(signAdmin(`${expires}.${nonce}`, password, await adminSessionEpoch())));
}
