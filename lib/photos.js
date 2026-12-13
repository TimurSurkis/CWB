import 'server-only'
import { join } from 'node:path'
import { photoName, photoType } from './photo-names.mjs'

export const photosDir =
	process.env.PHOTOS_DIR || join(process.cwd(), 'data', 'photos')

export { photoName, photoType }
