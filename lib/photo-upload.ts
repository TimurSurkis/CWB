import 'server-only';
import { randomUUID } from 'node:crypto';
import { unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { photosDir } from './photos';
import type { ErrorCode } from './event-types';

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

export async function removePhoto(name?: string) {
  if (!name) return;
  await unlink(join(photosDir, name)).catch(() => {});
}
