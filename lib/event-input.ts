import { Temporal } from '@js-temporal/polyfill';
import rules from '../config/content-rules.json';
import { categories } from './presentation';
import { photoName } from './photo-names.mts';
import { maxPhotos, type ErrorCode, type EventContent, type FieldErrors, type Price, type TimeOffsets } from './event-types';

const categoryKeys = new Set<string>(categories.map(item => item.key));

export const zone = 'Europe/Warsaw';
const datePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const linkPattern = /(?:\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.|mailto:)|[\p{L}\d-]+\.(?:pl|com|net|org|eu|info|dev|io|gov|edu|me|ly|co|at|be|de|uk|xyz|app|online|site|shop|club|art|events|xn--[a-z0-9-]+)(?![\p{L}\d-]))/iu;

export function readText(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

export function readEmail(data: FormData) {
  const email = readText(data, 'email').toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email) ? email : null;
}

export function textError(value: string, max: number, required = true) {
  if (!value && required) return 'required';
  if (Array.from(value).length > max) return 'tooLong';
  if (linkPattern.test(value)) return 'links';
  const words = value.normalize('NFKC').toLocaleLowerCase('pl').match(/\p{L}+/gu) ?? [];
  if (words.some(word => rules.stopWords.includes(word))) return 'blockedText';
}

function organizerUrl(value: string) {
  if (value.length > 2000 || /\s/.test(value) || !/^https:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    const domain = url.hostname.replace(/\.$/, '');
    const disallowed = [...rules.blockedDomains, ...rules.shorteners];
    if (url.username || url.password || !domain.includes('.') ||
        disallowed.some(host => domain === host || domain.endsWith(`.${host}`))) return null;
    return url.href;
  } catch {
    return null;
  }
}

type LocalTime = { time?: Temporal.ZonedDateTime; error?: ErrorCode; offsets?: TimeOffsets };

function localTime(value: string, choice: string): LocalTime {
  if (!datePattern.test(value)) return { error: 'date' };
  try {
    const wall = Temporal.PlainDateTime.from(value);
    const earlier = wall.toZonedDateTime(zone, { disambiguation: 'earlier' });
    const later = wall.toZonedDateTime(zone, { disambiguation: 'later' });
    if (!earlier.toPlainDateTime().equals(wall)) return { error: 'gap' };
    if (earlier.epochMilliseconds === later.epochMilliseconds) return { time: earlier };
    if (choice === 'earlier') return { time: earlier };
    if (choice === 'later') return { time: later };
    return { error: 'fold', offsets: [earlier.offset, later.offset] };
  } catch {
    return { error: 'date' };
  }
}

export function validateContent(content: Omit<EventContent, 'price'>): FieldErrors {
  const errors: FieldErrors = {};
  for (const [field, limit] of [['title', 120], ['description', 3000], ['organizer', 100]] as const) {
    const error = textError(content[field], limit);
    if (error) errors[field] = error;
  }
  if (content.url && !organizerUrl(content.url)) errors.url = 'url';
  if (!content.category || !categoryKeys.has(content.category)) errors.category = 'category';
  if (content.photo && !photoName.test(content.photo)) errors.photo = 'photoType';
  if (content.photos !== undefined && content.photos !== null) {
    if (!Array.isArray(content.photos) || content.photos.length > maxPhotos) {
      errors.photos = 'photoCount';
    } else if (content.photos.some(name => typeof name !== 'string' || !photoName.test(name))) {
      errors.photos = 'photoType';
    }
  }
  return errors;
}

export function isPrice(value: string): value is Price {
  return value === 'unspecified' || value === 'free' || value === 'paid';
}

export function readEvent(data: FormData) {
  const price = readText(data, 'price');
  const amount = readText(data, 'amount').replace(',', '.');
  const content: Omit<EventContent, 'price'> = {
    title: readText(data, 'title'), description: readText(data, 'description'),
    organizer: readText(data, 'organizer'), url: readText(data, 'url'),
    category: readText(data, 'category'),
    amount: price === 'paid' ? amount : null,
  };
  const errors = validateContent(content);
  if (content.url && !errors.url) content.url = organizerUrl(content.url);
  if (!isPrice(price) ||
      (price === 'paid' && (!/^\d{1,8}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0))) {
    errors.amount = 'price';
  }
  const start = localTime(readText(data, 'starts'), readText(data, 'startsChoice'));
  const endValue = readText(data, 'ends');
  const end: LocalTime = endValue
    ? localTime(endValue, readText(data, 'endsChoice'))
    : { time: start.time?.startOfDay().add({ days: 1 }) };
  if (start.error) errors.starts = start.error;
  if (end.error) errors.ends = end.error;
  if (start.time && end.time && end.time.epochMilliseconds <= start.time.epochMilliseconds) errors.ends = 'order';
  if (end.time && end.time.epochMilliseconds <= Date.now()) errors.ends = 'ended';
  const submission = start.time && end.time && isPrice(price) ? {
    content: { ...content, price },
    startsAt: start.time.toInstant().toString(),
    endsAt: end.time.toInstant().toString(),
  } : null;
  return { submission, errors, offsets: { starts: start.offsets, ends: end.offsets } };
}

export const dateLabel = new Intl.DateTimeFormat('pl-PL', {
  dateStyle: 'long', timeStyle: 'short', timeZone: zone,
});
