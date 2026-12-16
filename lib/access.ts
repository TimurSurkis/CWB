import 'server-only';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { db } from './db';
import {
  adminIdentityForSession, googleAdminConfig, normalizeAdminEmail,
  readAdminSession, signAdminSession, type AdminIdentity, type AdminSession,
} from './admin-auth.mts';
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

export function googleAdminEnabled() {
  return googleAdminConfig(process.env) !== null;
}

export function adminLoginEnabled() {
  return localAdminEnabled() || googleAdminEnabled();
}

async function adminSessionEpoch() {
  const { rows } = await db.query<{ value: string }>(
    "SELECT value FROM app_settings WHERE key = 'admin_session_epoch'",
  );
  return rows[0]?.value ?? 'initial';
}

async function createSignedAdminSession(session: Omit<AdminSession, 'expires'>, secret: string) {
  const expires = Date.now() + adminAge * 1000;
  return signAdminSession({ ...session, expires, nonce: token() }, secret, await adminSessionEpoch());
}

export async function createAdminSession(password: string) {
  const expected = localPassword();
  if (!expected || !timingSafeEqual(Buffer.from(hash(password)), Buffer.from(hash(expected)))) return null;
  return createSignedAdminSession({ method: 'local', email: null }, expected);
}

export async function createGoogleAdminSession(email: string) {
  const config = googleAdminConfig(process.env);
  if (!config) return null;
  const normalized = normalizeAdminEmail(email);
  if (!config.adminEmails.includes(normalized)) return null;
  return createSignedAdminSession({ method: 'google', email: normalized }, config.sessionSecret);
}

export async function currentAdmin(): Promise<AdminIdentity | null> {
  const value = (await cookies()).get(adminCookie)?.value;
  if (!value) return null;
  const epoch = await adminSessionEpoch();
  const password = localPassword();
  if (password) {
    const session = readAdminSession(value, password, epoch, 'local');
    const identity = session ? adminIdentityForSession(session) : null;
    if (identity) return identity;
  }
  const config = googleAdminConfig(process.env);
  if (config) {
    const session = readAdminSession(value, config.sessionSecret, epoch, 'google');
    if (session?.email && config.adminEmails.includes(session.email)) {
      const identity = adminIdentityForSession(session);
      if (identity) return identity;
    }
  }
  return null;
}

export async function isAdmin() {
  return Boolean(await currentAdmin());
}
