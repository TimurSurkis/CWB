import { isAdmin, isId } from '../../../../../lib/access';
import { applicationDetail } from '../../../../../lib/admin-application-detail';
import { photosOf } from '../../../../../lib/event-types';
import { photoName, photoResponse } from '../../../../../lib/photos';

export async function GET(_request: Request, { params }: RouteContext<'/admin/[id]/foto/[name]'>) {
  const { id, name } = await params;
  if (!isId(id) || !await isAdmin() || !photoName.test(name)) return new Response(null, { status: 404 });
  const detail = await applicationDetail(id);
  const photos = detail?.display ? photosOf(detail.display.content) : [];
  return photos.includes(name)
    ? photoResponse(name)
    : new Response(null, { status: 404 });
}
