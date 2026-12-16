import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import {
  adminActorForEmail, adminDestination, adminIdentityForSession, googleAdminConfig,
  isAdminActor, isAllowedAdminEmail, readAdminOAuthState, readAdminSession,
  signAdminOAuthState, signAdminSession,
} from '../lib/admin-auth.mts';
import type { AdminOAuthState } from '../lib/admin-auth.mts';
import { readCookie } from '../lib/cookie.mts';
import { googleAuthUrl, googleRedirectUri, verifyGoogleCode } from '../lib/google-oauth.mts';
import type { GoogleFetch } from '../lib/google-oauth.mts';

const secret = 's'.repeat(48);
const nonce = 'A'.repeat(43);
const uuid = randomUUID();

function configEnv(overrides: Record<string, string> = {}) {
  return {
    NODE_ENV: 'production',
    APP_URL: 'https://events.example.test',
    GOOGLE_CLIENT_ID: 'client.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'client-secret',
    ADMIN_SESSION_SECRET: secret,
    ADMIN_EMAILS: 'Admin@Example.com, second@example.com',
    ...overrides,
  };
}

test('normalizes allowed admin emails and keeps destinations inside moderation', () => {
  assert.deepEqual(
    [...googleAdminConfig(configEnv())!.adminEmails],
    ['admin@example.com', 'second@example.com'],
  );
  assert.equal(isAllowedAdminEmail('ADMIN@example.com', { ADMIN_EMAILS: 'admin@example.com' }), true);
  assert.equal(isAllowedAdminEmail('other@example.com', { ADMIN_EMAILS: 'admin@example.com' }), false);

  assert.equal(adminDestination(undefined), '/admin');
  assert.equal(adminDestination('poczta'), '/admin/poczta');
  assert.equal(adminDestination('publikujacy'), '/admin/publikujacy');
  assert.equal(adminDestination(uuid), `/admin/${uuid}`);
  assert.equal(adminDestination(`zgloszenia/${uuid}`), `/admin/zgloszenia/${uuid}`);
  assert.equal(adminDestination('powiadomienia'), '/admin/powiadomienia');
  assert.equal(adminDestination('https://evil.example/'), '/admin');
  assert.equal(adminDestination('wydarzenia/not-a-uuid'), '/admin');

  assert.equal(adminActorForEmail('Admin@Example.com'), 'admin:admin@example.com');
  assert.equal(isAdminActor('local-admin'), true);
  assert.equal(isAdminActor('admin:admin@example.com'), true);
  assert.equal(isAdminActor('publisher:123'), false);
});

test('validates Google admin configuration', () => {
  assert.equal(googleAdminConfig({}), null);
  assert.throws(() => googleAdminConfig({ GOOGLE_CLIENT_ID: 'id' }), /GOOGLE_CLIENT_SECRET/);
  assert.throws(
    () => googleAdminConfig(configEnv({ APP_URL: 'http://events.example.test' })),
    /HTTPS/,
  );
  assert.throws(
    () => googleAdminConfig(configEnv({ ADMIN_SESSION_SECRET: 'short' })),
    /ADMIN_SESSION_SECRET/,
  );
  assert.throws(() => googleAdminConfig(configEnv({ ADMIN_EMAILS: '' })), /ADMIN_EMAILS/);
  assert.throws(() => googleAdminConfig(configEnv({ ADMIN_EMAILS: 'not-an-email' })), /invalid email/);

  const dev = googleAdminConfig(configEnv({ NODE_ENV: 'development', APP_URL: 'http://127.0.0.1:3000' }));
  assert.ok(dev);
  assert.equal(dev.appUrl, 'http://127.0.0.1:3000');
  assert.equal(googleRedirectUri(dev), 'http://127.0.0.1:3000/admin/login/google/callback');
});

test('signs admin sessions with expiry, method, epoch and account identity', () => {
  const now = 1_700_000_000_000;
  const token = signAdminSession({
    method: 'google', email: 'admin@example.com', expires: now + 60_000, nonce,
  }, secret, 'epoch-1');
  assert.deepEqual(readAdminSession(token, secret, 'epoch-1', 'google', now), {
    method: 'google', email: 'admin@example.com', expires: now + 60_000,
  });
  assert.deepEqual(adminIdentityForSession({
    method: 'google', email: 'admin@example.com', expires: now + 60_000,
  }), { actor: 'admin:admin@example.com', email: 'admin@example.com', method: 'google' });
  assert.equal(readAdminSession(token, 'x'.repeat(48), 'epoch-1', 'google', now), null);
  assert.equal(readAdminSession(token, secret, 'epoch-2', 'google', now), null);
  assert.equal(readAdminSession(token, secret, 'epoch-1', 'local', now), null);
  assert.equal(readAdminSession(token, secret, 'epoch-1', 'google', now + 60_000), null);
  assert.equal(readAdminSession(`${token}x`, secret, 'epoch-1', 'google', now), null);

  const local = signAdminSession({
    method: 'local', email: null, expires: now + 60_000, nonce,
  }, secret, 'epoch-1');
  assert.deepEqual(readAdminSession(local, secret, 'epoch-1', 'local', now), {
    method: 'local', email: null, expires: now + 60_000,
  });
  assert.equal(readAdminSession(local, secret, 'epoch-1', 'google', now), null);

  const unnormalized = signAdminSession({
    method: 'google', email: 'Admin@Example.com', expires: now + 60_000, nonce,
  }, secret, 'epoch-1');
  assert.equal(readAdminSession(unnormalized, secret, 'epoch-1', 'google', now), null);
});

test('protects the OAuth state cookie and destination with a signature', () => {
  const now = 1_700_000_000_000;
  const state = 'B'.repeat(43);
  const payload: AdminOAuthState = {
    state, verifier: 'C'.repeat(43), destination: `/admin/powiadomienia/${uuid}`, expires: now + 600_000,
  };
  const token = signAdminOAuthState(payload, secret);
  assert.deepEqual(readAdminOAuthState(token, secret, state, now), payload);
  assert.equal(readAdminOAuthState(token, secret, 'D'.repeat(43), now), null);
  assert.equal(readAdminOAuthState(token, secret, state, now + 600_000), null);
  assert.equal(readAdminOAuthState(token, 'x'.repeat(48), state, now), null);
  assert.equal(readAdminOAuthState(`${token}x`, secret, state, now), null);

  const external = signAdminOAuthState({ ...payload, destination: 'https://evil.example' }, secret);
  assert.equal(readAdminOAuthState(external, secret, state, now), null);
  const badVerifier = signAdminOAuthState({ ...payload, verifier: 'short' }, secret);
  assert.equal(readAdminOAuthState(badVerifier, secret, state, now), null);
});

test('builds the Google authorization URL and verifies the account profile', async () => {
  const config = googleAdminConfig(configEnv())!;
  const state = 'B'.repeat(43);
  const challenge = 'E'.repeat(43);
  const url = googleAuthUrl(config, state, challenge);
  assert.equal(url.origin, 'https://accounts.google.com');
  assert.equal(url.pathname, '/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('client_id'), config.clientId);
  assert.equal(url.searchParams.get('redirect_uri'), 'https://events.example.test/admin/login/google/callback');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('scope'), 'openid email');
  assert.equal(url.searchParams.get('state'), state);
  assert.equal(url.searchParams.get('code_challenge'), challenge);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');

  const calls: string[] = [];
  const fake: GoogleFetch = async (input, init) => {
    const target = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    calls.push(target);
    if (target === 'https://oauth2.googleapis.com/token') {
      assert.equal(init?.method, 'POST');
      const body = new URLSearchParams(String(init?.body));
      assert.equal(body.get('code'), 'code-123');
      assert.equal(body.get('code_verifier'), 'C'.repeat(43));
      assert.equal(body.get('client_id'), config.clientId);
      assert.equal(body.get('client_secret'), config.clientSecret);
      assert.equal(body.get('redirect_uri'), 'https://events.example.test/admin/login/google/callback');
      assert.equal(body.get('grant_type'), 'authorization_code');
      return new Response(JSON.stringify({ access_token: 'access-123' }), { status: 200 });
    }
    if (target === 'https://openidconnect.googleapis.com/v1/userinfo') {
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer access-123');
      return new Response(JSON.stringify({
        sub: 'google-user', email: 'Admin@Example.com', email_verified: true,
      }), { status: 200 });
    }
    throw new Error(`unexpected request ${target}`);
  };
  assert.deepEqual(await verifyGoogleCode(config, 'code-123', 'C'.repeat(43), fake), {
    email: 'admin@example.com',
  });
  assert.deepEqual(calls, [
    'https://oauth2.googleapis.com/token',
    'https://openidconnect.googleapis.com/v1/userinfo',
  ]);

  const tokenFailure: GoogleFetch = async () => new Response('{}', { status: 400 });
  await assert.rejects(
    verifyGoogleCode(config, 'code-123', 'C'.repeat(43), tokenFailure),
    /google-token-exchange-failed/,
  );

  const unverified: GoogleFetch = async input => {
    const target = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (target === 'https://oauth2.googleapis.com/token') {
      return new Response(JSON.stringify({ access_token: 'access-123' }), { status: 200 });
    }
    return new Response(JSON.stringify({
      sub: 'google-user', email: 'admin@example.com', email_verified: false,
    }), { status: 200 });
  };
  await assert.rejects(
    verifyGoogleCode(config, 'code-123', 'C'.repeat(43), unverified),
    /google-profile-invalid/,
  );
});

test('reads a cookie value from the request header', () => {
  assert.equal(readCookie('a=1; cwb_admin_oauth=abc.def; b=2', 'cwb_admin_oauth'), 'abc.def');
  assert.equal(readCookie('a=1', 'missing'), null);
  assert.equal(readCookie(null, 'cwb_admin_oauth'), null);
});
