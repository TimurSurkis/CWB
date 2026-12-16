import { createHash, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  adminDestination, adminOAuthCookieName, googleAdminConfig, signAdminOAuthState,
} from '../../../../lib/admin-auth.mts';
import { googleAuthUrl } from '../../../../lib/google-oauth.mts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const config = googleAdminConfig(process.env);
  if (!config) return new Response(null, { status: 404 });
  const requestUrl = new URL(request.url);
  const destination = adminDestination(requestUrl.searchParams.get('next'));
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const cookie = signAdminOAuthState({
    state, verifier, destination, expires: Date.now() + 10 * 60 * 1000,
  }, config.sessionSecret);
  const response = NextResponse.redirect(googleAuthUrl(config, state, challenge), 303);
  response.headers.set('Cache-Control', 'no-store');
  response.cookies.set(adminOAuthCookieName, cookie, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/admin/login/google',
    maxAge: 600,
  });
  return response;
}
