import 'server-only';
import { randomUUID } from 'node:crypto';
import { unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { photosDir } from './photos';
import { maxPhotos, type ErrorCode } from './event-types';

export const photoLimit = 5 * 1024 * 1024;

const formats = new Set(['jpeg', 'png', 'webp']);

export async function savePhoto(file: FormDataEntryValue | null): Promise<{ name?: string; error?: ErrorCode }> {
  if (!file || typeof file === 'string' || !file.size) return {};
  if (file.size > photoLimit) return { error: 'photoSize' };
  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const image = sharp(buffer, { failOn: 'error', limitInputPixels: 40_000_000 });
    const meta = await image.metadata();
    if (!formats.has(meta.format) || !meta.width || !meta.height) return { error: 'photoType' };
    const output = await image
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
    const name = `${randomUUID()}.jpg`;
    await writeFile(join(photosDir, name), output);
    return { name };
  } catch {
    return { error: 'photoType' };
  }
}

export async function savePhotos(files: FormDataEntryValue[], max = maxPhotos): Promise<{ names: string[]; error?: ErrorCode }> {
  const selected = files.filter((file): file is File => typeof file !== 'string' && file.size > 0);
  if (selected.length > max) return { names: [], error: 'photoCount' };
  const names: string[] = [];
  for (const file of selected) {
    const result = await savePhoto(file);
    if (result.error) {
      await removePhotos(names);
      return { names: [], error: result.error };
    }
    if (result.name) names.push(result.name);
  }
  return { names };
}

export async function removePhoto(name?: string) {
  if (!name) return;
  await unlink(join(photosDir, name)).catch(() => {});
}

export async function removePhotos(names: string[] = []) {
  await Promise.all(names.map(name => removePhoto(name)));
}
