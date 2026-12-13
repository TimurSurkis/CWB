import { dayDistance, dayKey } from '../../lib/presentation';

function addDays(key, days) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day) + days * 86400000).toISOString().slice(0, 10);
}

function weekendDays(today) {
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  const saturday = weekday === 6 ? 0 : weekday === 0 ? -1 : 6 - weekday;
  return new Set([addDays(today, saturday), addDays(today, saturday + 1)]);
}

export function normalize(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pl');
}

export function matchesTab(event, tab, now) {
  if (tab === 'all') return true;
  const key = dayKey(new Date(event.startsAt));
  const today = dayKey(now);
  if (tab === 'today') return dayDistance(key, today) === 0;
  if (tab === 'weekend') return weekendDays(today).has(key);
  if (tab === 'week') {
    const distance = dayDistance(key, today);
    return distance >= 0 && distance <= 7;
  }
  return true;
}

export function matchesFilters(event, filters, query) {
  const wantsFree = filters.includes('za-darmo');
  const chosen = filters.filter(key => key !== 'za-darmo');
  if (wantsFree && !event.free) return false;
  if (chosen.length && !chosen.includes(event.category)) return false;
  if (query.trim()) {
    const needle = normalize(query.trim());
    const haystack = normalize([event.title, event.description, event.venue, event.street, event.organizer]
      .filter(Boolean).join(' '));
    if (!haystack.includes(needle)) return false;
  }
  return true;
}
