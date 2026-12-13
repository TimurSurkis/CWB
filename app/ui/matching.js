import { dayKey } from '../../lib/presentation';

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
  const start = dayKey(new Date(event.startsAt));
  const end = dayKey(new Date(new Date(event.endsAt).getTime() - 1));
  const today = dayKey(now);
  if (tab === 'today') return start <= today && end >= today;
  if (tab === 'weekend') {
    const days = [...weekendDays(today)].sort();
    return start <= days[days.length - 1] && end >= days[0];
  }
  if (tab === 'week') return start <= addDays(today, 7) && end >= today;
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
