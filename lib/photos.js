import 'server-only'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { photoName, photoType } from './photo-names.mjs'

export const photosDir =
	process.env.PHOTOS_DIR || join(process.cwd(), 'data', 'photos')

export { photoName, photoType }

export async function photoResponse(name) {
	if (!photoName.test(name)) return new Response(null, { status: 404 })
	let file
	try {
		const path = join(/* turbopackIgnore: true */ photosDir, name)
		file = await readFile(/* turbopackIgnore: true */ path)
	} catch {
		return new Response(null, { status: 404 })
	}
	return new Response(file, {
		headers: {
			'Content-Type': photoType(name),
			'Content-Length': String(file.byteLength),
			'Cache-Control': 'no-store',
			'X-Content-Type-Options': 'nosniff',
		},
	})
}
