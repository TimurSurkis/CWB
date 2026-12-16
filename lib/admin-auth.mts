import { createHmac, timingSafeEqual } from 'node:crypto';
import { parseAppUrl } from './app-url.mts';

export type AdminIdentity = {
  actor: string;
  email: string | null;
  method: 'local' | 'google';
};

export type AdminSession = {
  method: 'local' | 'google';
  email: string | null;
  expires: number;
};

export type GoogleAdminConfig = {
  clientId: string;
  clientSecret: string;
  sessionSecret: string;
  appUrl: string;
  adminEmails: string[];
};

export type AdminOAuthState = {
  state: string;
  verifier: string;
  destination: string;
  expires: number;
};

export const localAdminActor = 'local-admin';
export const adminActorPrefix = 'admin:';
export const adminOAuthCookieName = 'cwb_admin_oauth';
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const emailPattern = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;

export function normalizeAdminEmail(email: string) {
  return email.trim().toLowerCase();
}

export function isAdminEmail(email: string) {
  return emailPattern.test(email);
}

export function parseAdminEmails(value: string | undefined) {
  if (!value) return [];
  const emails = new Set<string>();
  for (const part of value.split(/[,\s]+/)) {
    const email = normalizeAdminEmail(part);
    if (emailPattern.test(email)) emails.add(email);
  }
  return [...emails];
}

function strictAdminEmails(value: string | undefined) {
  const entries = (value ?? '').split(/[,\s]+/).filter(Boolean);
  if (!entries.length) throw new Error('ADMIN_EMAILS is required for Google admin sign-in');
  const emails = new Set<string>();
  for (const entry of entries) {
    const email = normalizeAdminEmail(entry);
    if (!emailPattern.test(email)) throw new Error('ADMIN_EMAILS contains an invalid email address');
    emails.add(email);
  }
  return [...emails];
}

export function isAllowedAdminEmail(email: string, env: Record<string, string | undefined>) {
  const normalized = normalizeAdminEmail(email);
  return parseAdminEmails(env.ADMIN_EMAILS).includes(normalized);
}

export function adminActorForEmail(email: string) {
  return `${adminActorPrefix}${normalizeAdminEmail(email)}`;
}

export function isAdminActor(actor: string) {
  return actor === localAdminActor || actor.startsWith(adminActorPrefix);
}

export function adminDestination(value: string | null | undefined) {
  if (typeof value !== 'string') return '/admin';
  if (value === 'poczta') return '/admin/poczta';
  if (value === 'publikujacy') return '/admin/publikujacy';
  if (uuidPattern.test(value)) return `/admin/${value}`;
  const [section, id, ...extra] = value.split('/');
  if (
    ['zgloszenia', 'wydarzenia', 'powiadomienia'].includes(section) &&
    !extra.length &&
    (id === undefined || uuidPattern.test(id))
  ) {
    return id ? `/admin/${section}/${id}` : `/admin/${section}`;
  }
  return '/admin';
}

function isAdminPath(value: string) {
  if (value === '/admin' || value === '/admin/poczta' || value === '/admin/publikujacy') return true;
  if (value.startsWith('/admin/') && uuidPattern.test(value.slice('/admin/'.length))) return true;
  const match = /^\/admin\/(zgloszenia|wydarzenia|powiadomienia)(?:\/(.+))?$/.exec(value);
  return Boolean(match && (match[2] === undefined || uuidPattern.test(match[2])));
}

export function googleAdminConfig(env: Record<string, string | undefined>): GoogleAdminConfig | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim() ?? '';
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim() ?? '';
  const sessionSecret = env.ADMIN_SESSION_SECRET?.trim() ?? '';
  const emailsValue = env.ADMIN_EMAILS?.trim() ?? '';
  if (!clientId && !clientSecret && !sessionSecret && !emailsValue) return null;
  if (!clientId) throw new Error('GOOGLE_CLIENT_ID is required for Google admin sign-in');
  if (!clientSecret) throw new Error('GOOGLE_CLIENT_SECRET is required for Google admin sign-in');
  if (sessionSecret.length < 32) throw new Error('ADMIN_SESSION_SECRET must be at least 32 characters');
  return {
    clientId,
    clientSecret,
    sessionSecret,
    adminEmails: strictAdminEmails(emailsValue),
    appUrl: parseAppUrl(env.APP_URL, env.NODE_ENV === 'production'),
  };
}

function hmac(value: string, secret: string) {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

function sameString(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function decodeSignedPayload(value: string, domain: string, secret: string) {
  const parts = value.split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  if (!payload || !signature) return null;
  const expected = hmac(`${domain}:${payload}`, secret);
  if (!sameString(signature, expected)) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

export function signAdminSession(session: AdminSession & { nonce: string }, secret: string, epoch: string) {
  const payload = Buffer.from(JSON.stringify({ v: 1, ...session })).toString('base64url');
  return `${payload}.${hmac(`cwb-admin-session:${epoch}:${payload}`, secret)}`;
}

export function readAdminSession(
  value: string, secret: string, epoch: string, expectedMethod: AdminSession['method'], now = Date.now(),
): AdminSession | null {
  const data = decodeSignedPayload(value, `cwb-admin-session:${epoch}`, secret);
  if (!data) return null;
  if (data.v !== 1 || data.method !== expectedMethod) return null;
  if (typeof data.expires !== 'number' || !Number.isSafeInteger(data.expires) || data.expires <= now) return null;
  if (typeof data.nonce !== 'string' || !tokenPattern.test(data.nonce)) return null;
  if (expectedMethod === 'local') {
    if (data.email !== null) return null;
    return { method: 'local', email: null, expires: data.expires };
  }
  if (
    typeof data.email !== 'string' ||
    !emailPattern.test(data.email) ||
    data.email !== normalizeAdminEmail(data.email)
  ) return null;
  return { method: 'google', email: data.email, expires: data.expires };
}

export function signAdminOAuthState(value: AdminOAuthState, secret: string) {
  const payload = Buffer.from(JSON.stringify({ v: 1, ...value })).toString('base64url');
  return `${payload}.${hmac(`cwb-admin-oauth:${payload}`, secret)}`;
}

export function readAdminOAuthState(
  token: string, secret: string, expectedState: string, now = Date.now(),
): AdminOAuthState | null {
  const data = decodeSignedPayload(token, 'cwb-admin-oauth', secret);
  if (!data) return null;
  if (data.v !== 1) return null;
  if (typeof data.state !== 'string' || !tokenPattern.test(data.state)) return null;
  if (!sameString(data.state, expectedState)) return null;
  if (typeof data.verifier !== 'string' || !/^[A-Za-z0-9_-]{43,128}$/.test(data.verifier)) return null;
  if (typeof data.destination !== 'string' || !isAdminPath(data.destination)) return null;
  if (typeof data.expires !== 'number' || !Number.isSafeInteger(data.expires) || data.expires <= now) return null;
  return { state: data.state, verifier: data.verifier, destination: data.destination, expires: data.expires };
}

export function adminIdentityForSession(session: AdminSession): AdminIdentity | null {
  if (session.method === 'local') {
    return session.email === null ? { actor: localAdminActor, email: null, method: 'local' } : null;
  }
  return session.email ? { actor: adminActorForEmail(session.email), email: session.email, method: 'google' } : null;
}
