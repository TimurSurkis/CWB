export const photoName = /^[a-z0-9][a-z0-9-]{0,80}\.(?:jpg|png|webp)$/;

const types: Readonly<Record<string, string | undefined>> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export function photoType(name: string) {
  return types[name.split('.').pop() ?? ''];
}
