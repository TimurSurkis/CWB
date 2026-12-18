import { isAdmin, isId } from '../../../../../../lib/access';
import { db } from '../../../../../../lib/db';
import { photosOf, type EventContent } from '../../../../../../lib/event-types';
import { photoName, photoResponse } from '../../../../../../lib/photos';

export async function GET(_request: Request, { params }: RouteContext<'/admin/wydarzenia/[id]/foto/[name]'>) {
  const { id, name } = await params;
  if (!isId(id) || !await isAdmin() || !photoName.test(name)) return new Response(null, { status: 404 });
  const { rows: [event] } = await db.query<{ content: EventContent | null }>(`
    SELECT v.content
    FROM events e JOIN event_versions v ON v.id = e.published_version_id
    WHERE e.id = $1
  `, [id]);
  const photos = event?.content ? photosOf(event.content) : [];
  return photos.includes(name)
    ? photoResponse(name)
    : new Response(null, { status: 404 });
}
