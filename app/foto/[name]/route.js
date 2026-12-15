import { publicPhoto } from '../../../lib/applications'
import { photoName, photoResponse } from '../../../lib/photos'

export const dynamic = 'force-dynamic'

export async function GET(request, { params }) {
	const { name } = await params
	if (!photoName.test(name) || !(await publicPhoto(name))) {
		return new Response(null, { status: 404 })
	}
	return photoResponse(name)
}
