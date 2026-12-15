import { findAddresses } from '../../../lib/places';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q')?.trim() ?? '';
  if (query.length >= 2 && query.length <= 100) return Response.json(await findAddresses(query));
  if (!searchParams.has('lng') || !searchParams.has('lat')) return Response.json([]);
  const lng = Number(searchParams.get('lng'));
  const lat = Number(searchParams.get('lat'));
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 90) {
    return Response.json([]);
  }
  return Response.json(await findAddresses('', { lng, lat }));
}
