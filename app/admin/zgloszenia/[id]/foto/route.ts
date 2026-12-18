import { isAdmin, isId } from '../../../../../lib/access';
import { db } from '../../../../../lib/db';
import { photosOf, type EventContent } from '../../../../../lib/event-types';
import { photoName, photoResponse } from '../../../../../lib/photos';

export async function GET(_request: Request, { params }: RouteContext<'/admin/zgloszenia/[id]/foto'>) {
  const { id } = await params;
  if (!isId(id) || !await isAdmin()) return new Response(null, { status: 404 });
  const { rows: [report] } = await db.query<{ content: EventContent | null }>(`
    SELECT v.content
    FROM event_reports r JOIN event_versions v ON v.id = r.version_id
    WHERE r.id = $1
  `, [id]);
  const photo = report?.content ? photosOf(report.content)[0] ?? null : null;
  return photo && photoName.test(photo)
    ? photoResponse(photo)
    : new Response(null, { status: 404 });
}
