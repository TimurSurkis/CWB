import { NextResponse } from 'next/server';
import { isId } from '../../../lib/access';
import { publicEventsByIds } from '../../../lib/applications';
import { presentEvent, type SavedEventsResponse } from '../../../lib/presentation';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<NextResponse<SavedEventsResponse>> {
  const value = new URL(request.url).searchParams.get('ids') ?? '';
  const ids = [...new Set(value.split(',').filter(isId))].slice(0, 50);
  if (!ids.length) return NextResponse.json({ events: [] });
  const rows = await publicEventsByIds(ids);
  const now = new Date();
  return NextResponse.json({ events: rows.map(row => presentEvent(row, now)) });
}
