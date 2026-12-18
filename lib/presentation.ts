import { photosOf, type EventContent, type PublicEventRow } from './event-types';

export const zone = 'Europe/Warsaw';

export const categories = [
  { key: 'koncerty', label: 'Koncerty' },
  { key: 'warsztaty', label: 'Warsztaty' },
  { key: 'kultura', label: 'Kultura' },
  { key: 'sport', label: 'Sport' },
  { key: 'spolecznosc', label: 'Społeczność' },
] as const;

export type CategoryKey = typeof categories[number]['key'];

export function categoryLabel(key: string | null | undefined) {
  return categories.find(item => item.key === key)?.label ?? null;
}

const dayParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
});
const weekday = new Intl.DateTimeFormat('pl-PL', { timeZone: zone, weekday: 'short' });
const monthShort = new Intl.DateTimeFormat('pl-PL', { timeZone: zone, month: 'short' });
const monthsGenitive = [
  'stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca',
  'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia',
];
const clock = new Intl.DateTimeFormat('pl-PL', {
  timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const fullDate = new Intl.DateTimeFormat('pl-PL', {
  timeZone: zone, dateStyle: 'long',
});
const currency = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' });

function parts(format: Intl.DateTimeFormat, value: Date) {
  return Object.fromEntries(format.formatToParts(value)
    .filter(part => part.type !== 'literal')
    .map(part => [part.type, part.value]));
}

const dayShort = new Intl.DateTimeFormat('pl-PL', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: zone,
});
const clockTime = new Intl.DateTimeFormat('pl-PL', {
  hour: '2-digit', minute: '2-digit', timeZone: zone, hourCycle: 'h23',
});

export function eventDateRangeLabel(starts: Date, ends: Date): string {
  if (dayKey(starts) === dayKey(ends)) {
    return `${dayShort.format(starts)} · ${clockTime.format(starts)}–${clockTime.format(ends)}`;
  }
  return `${dayShort.format(starts)}, ${clockTime.format(starts)} — ${dayShort.format(ends)}, ${clockTime.format(ends)}`;
}

export function dayKey(value: Date) {
  const { year, month, day } = parts(dayParts, value);
  return `${year}-${month}-${day}`;
}

function keyNumber(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return Date.UTC(year, month - 1, day) / 86400000;
}

export function dayDistance(key: string, today: string) {
  return keyNumber(key) - keyNumber(today);
}

export function dateTimeLabel(value: Date | string, now = new Date()) {
  const date = new Date(value);
  const distance = dayDistance(dayKey(date), dayKey(now));
  const time = clock.format(date);
  if (distance === 0) return `Dziś, ${time}`;
  if (distance === 1) return `Jutro, ${time}`;
  if (distance === -1) return `Wczoraj, ${time}`;
  const name = parts(weekday, date).weekday.replace(/\.$/, '');
  const short = name.charAt(0).toUpperCase() + name.slice(1);
  return `${short}, ${parts(dayParts, date).day} ${monthShort.format(date)} · ${time}`;
}

export function fullDateLabel(value: Date | string) {
  return fullDate.format(new Date(value));
}

export function priceLabel(content: Partial<Pick<EventContent, 'price' | 'amount'>>) {
  if (content.price === 'free') return 'Wstęp wolny';
  if (content.price === 'paid') return currency.format(Number(content.amount));
  return 'Cena niepodana';
}

export function presentEvent(row: PublicEventRow, now = new Date()) {
  const content = row.content;
  const starts = new Date(row.starts_at);
  const photos = photosOf(content);
  const street = [row.street, row.house].filter(Boolean).join(' ');
  const venue = row.venue || street || null;
  const addressLine = venue === street
    ? row.city
    : [street, row.city].filter(Boolean).join(', ');
  return {
    id: row.id,
    title: content.title,
    description: content.description,
    organizer: content.organizer,
    verified: Boolean(row.verified),
    url: content.url || null,
    photo: photos[0] ?? null,
    photos,
    category: content.category || null,
    categoryLabel: categoryLabel(content.category),
    price: content.price,
    amount: content.amount,
    priceLabel: priceLabel(content),
    free: content.price === 'free',
    cancelled: Boolean(row.cancelled_at),
    ongoing: Boolean(row.ongoing),
    startsAt: starts.toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    startsFull: fullDateLabel(starts),
    timeLabel: dateTimeLabel(starts, now),
    dayNumber: parts(dayParts, starts).day,
    monthLabel: monthsGenitive[Number(parts(dayParts, starts).month) - 1],
    venue,
    street,
    city: row.city || 'Kielce',
    addressLine,
    lng: row.lng === null || row.lng === undefined ? null : Number(row.lng),
    lat: row.lat === null || row.lat === undefined ? null : Number(row.lat),
  };
}

export type PresentedEvent = ReturnType<typeof presentEvent>;
export type SavedEventsResponse = { events: PresentedEvent[] };
