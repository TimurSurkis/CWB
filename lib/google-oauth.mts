import { isAdminEmail, normalizeAdminEmail, type GoogleAdminConfig } from './admin-auth.mts';

export type GoogleProfile = {
  email: string;
};

export type GoogleFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export function googleRedirectUri(config: GoogleAdminConfig) {
  return `${config.appUrl}/admin/login/google/callback`;
}

export function googleAuthUrl(config: GoogleAdminConfig, state: string, codeChallenge: string) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('redirect_uri', googleRedirectUri(config));
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'openid email');
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('prompt', 'select_account');
  return url;
}

export async function verifyGoogleCode(
  config: GoogleAdminConfig,
  code: string,
  codeVerifier: string,
  fetchImpl: GoogleFetch = fetch,
): Promise<GoogleProfile> {
  const tokenResponse = await fetchImpl('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: googleRedirectUri(config),
      grant_type: 'authorization_code',
      code_verifier: codeVerifier,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!tokenResponse.ok) throw new Error('google-token-exchange-failed');
  const token: unknown = await tokenResponse.json();
  const accessToken = typeof token === 'object' && token !== null && 'access_token' in token
    ? token.access_token
    : null;
  if (typeof accessToken !== 'string' || !accessToken) throw new Error('google-token-exchange-failed');

  const profileResponse = await fetchImpl('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!profileResponse.ok) throw new Error('google-userinfo-failed');
  const profile: unknown = await profileResponse.json();
  if (typeof profile !== 'object' || profile === null) throw new Error('google-profile-invalid');
  const value = profile as Record<string, unknown>;
  if (
    value.email_verified !== true ||
    typeof value.email !== 'string' ||
    typeof value.sub !== 'string' ||
    !value.sub
  ) throw new Error('google-profile-invalid');
  const email = normalizeAdminEmail(value.email);
  if (!isAdminEmail(email)) throw new Error('google-profile-invalid');
  return { email };
}
