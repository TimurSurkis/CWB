import { isAdmin, isId } from '../../../../../lib/access';
import { db } from '../../../../../lib/db';
import { photoName, photoResponse } from '../../../../../lib/photos';

export async function GET(_request: Request, { params }: RouteContext<'/admin/zgloszenia/[id]/foto'>) {
  const { id } = await params;
  if (!isId(id) || !await isAdmin()) return new Response(null, { status: 404 });
  const { rows: [report] } = await db.query<{ photo: string | null }>(`
    SELECT v.content->>'photo' AS photo
    FROM event_reports r JOIN event_versions v ON v.id = r.version_id
    WHERE r.id = $1
  `, [id]);
  return report?.photo && photoName.test(report.photo)
    ? photoResponse(report.photo)
    : new Response(null, { status: 404 });
}
