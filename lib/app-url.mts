export function parseAppUrl(value: string | undefined, production: boolean) {
  if (!value) throw new Error('APP_URL is required');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('APP_URL must be a valid address');
  }
  if (url.username || url.password) throw new Error('APP_URL must not contain credentials');
  if (production ? url.protocol !== 'https:' : !['http:', 'https:'].includes(url.protocol)) {
    throw new Error(production ? 'APP_URL must use HTTPS in production' : 'APP_URL must use HTTP or HTTPS');
  }
  url.pathname = url.pathname.replace(/\/+$/, '');
  return url.toString().replace(/\/$/, '');
}
