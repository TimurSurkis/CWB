import { NextResponse } from 'next/server';
import {
  adminAge, adminCookie, cookieOptions, createGoogleAdminSession,
} from '../../../../../lib/access';
import {
  adminOAuthCookieName, googleAdminConfig, readAdminOAuthState,
} from '../../../../../lib/admin-auth.mts';
import { readCookie } from '../../../../../lib/cookie.mts';
import { verifyGoogleCode } from '../../../../../lib/google-oauth.mts';

export const dynamic = 'force-dynamic';

function clearOAuthCookie(response: NextResponse) {
  response.cookies.set(adminOAuthCookieName, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/admin/login/google',
    maxAge: 0,
  });
}

export async function GET(request: Request) {
  const config = googleAdminConfig(process.env);
  const requestUrl = new URL(request.url);
  if (!config) return new Response(null, { status: 404 });

  const redirectTo = (path: string) => {
    const response = NextResponse.redirect(new URL(path, config.appUrl), 303);
    response.headers.set('Cache-Control', 'no-store');
    clearOAuthCookie(response);
    return response;
  };

  const state = requestUrl.searchParams.get('state');
  const code = requestUrl.searchParams.get('code');
  const failure = requestUrl.searchParams.get('error');
  const cookie = readCookie(request.headers.get('cookie'), adminOAuthCookieName);
  if (failure || !state || !code || !cookie) return redirectTo('/admin/odmowa');
  const saved = readAdminOAuthState(cookie, config.sessionSecret, state);
  if (!saved) return redirectTo('/admin/odmowa');

  try {
    const profile = await verifyGoogleCode(config, code, saved.verifier);
    if (!config.adminEmails.includes(profile.email)) return redirectTo('/admin/odmowa');
    const session = await createGoogleAdminSession(profile.email);
    if (!session) return redirectTo('/admin/odmowa');
    const response = NextResponse.redirect(new URL(saved.destination, config.appUrl), 303);
    response.headers.set('Cache-Control', 'no-store');
    clearOAuthCookie(response);
    response.cookies.set(adminCookie, session, cookieOptions(adminAge));
    return response;
  } catch (error) {
    console.error('Google admin sign-in failed', error instanceof Error ? error.name : 'unknown');
    return redirectTo('/admin/odmowa');
  }
}
