import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { publicPhoto } from '../../../lib/applications';
import { photoName, photoType, photosDir } from '../../../lib/photos';

export const dynamic = 'force-dynamic';

export async function GET(request, { params }) {
  const { name } = await params;
  if (!photoName.test(name) || !await publicPhoto(name)) {
    return new Response(null, { status: 404 });
  }
  let file;
  try {
    file = await readFile(join(photosDir, name));
  } catch {
    return new Response(null, { status: 404 });
  }
  return new Response(file, {
    headers: {
      'Content-Type': photoType(name),
      'Content-Length': String(file.byteLength),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
