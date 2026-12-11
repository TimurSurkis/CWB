import 'server-only';
import { join } from 'node:path';

export const photosDir = process.env.PHOTOS_DIR || join(process.cwd(), 'data', 'photos');

const types = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export const photoName = /^[a-z0-9][a-z0-9-]{0,80}\.(?:jpg|png|webp)$/;

export function photoType(name) {
  return types[name.split('.').pop()];
}
