import { isAdmin, isId } from '../../../../lib/access';
import { photosOf } from '../../../../lib/event-types';
import { applicationDetail } from '../../../../lib/admin-application-detail';
import { photoName, photoResponse } from '../../../../lib/photos';

export async function GET(_request: Request, { params }: RouteContext<'/admin/[id]/foto'>) {
  const { id } = await params;
  if (!isId(id) || !await isAdmin()) return new Response(null, { status: 404 });
  const detail = await applicationDetail(id);
  const photo = detail?.display ? photosOf(detail.display.content)[0] ?? null : null;
  return photo && photoName.test(photo)
    ? photoResponse(photo)
    : new Response(null, { status: 404 });
}
