import 'server-only'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { photoName, photoType } from './photo-names.mts'

export const photosDir =
	process.env.PHOTOS_DIR || join(process.cwd(), 'data', 'photos')

export { photoName, photoType }

export async function photoResponse(name: string) {
	const type = photoName.test(name) && photoType(name)
	if (!type) return new Response(null, { status: 404 })
	let file
	try {
		const path = join(/* turbopackIgnore: true */ photosDir, name)
		file = await readFile(/* turbopackIgnore: true */ path)
	} catch {
		return new Response(null, { status: 404 })
	}
	return new Response(file, {
		headers: {
			'Content-Type': type,
			'Content-Length': String(file.byteLength),
			'Cache-Control': 'no-store',
			'X-Content-Type-Options': 'nosniff',
		},
	})
}
