'use client';

import { useEffect, useState, type ComponentType } from 'react';
import { categories, type PresentedEvent } from '../../lib/presentation';
import { pl } from '../../lib/pl';
import AppHead from './app-head';
import EventCard from './event-card';
import EventsMap from './events-map';
import { matchesFilters, matchesTab, type DateTab, type FeedView } from './matching';
import { useSaved } from './saved';
import { CalendarIcon, CloseIcon, SearchIcon, SlidersIcon, categoryIcons } from './icons';

const tabs = [
  ['all', pl.feed.all],
  ['today', pl.feed.today],
  ['weekend', pl.feed.weekend],
  ['week', pl.feed.week],
] as const;

// Ordered so the chips wrap into two rows on narrow phones.
const chipCategories = ['spolecznosc', 'koncerty', 'sport', 'warsztaty', 'kultura']
  .map(key => categories.find(category => category.key === key))
  .filter(category => category !== undefined);
const chipFilters = [
  ...chipCategories.slice(0, 4),
  { key: 'za-darmo' as const, label: pl.feed.free },
  ...chipCategories.slice(4),
];

export default function Feed({ events, initial }: {
  events: PresentedEvent[]; initial: { tab: DateTab; filters: string[]; query: string; view: FeedView };
}) {
  const [tab, setTab] = useState(initial.tab);
  const [filters, setFilters] = useState(initial.filters);
  const [chipsOpen, setChipsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(Boolean(initial.query));
  const [query, setQuery] = useState(initial.query);
  const [view, setView] = useState(initial.view);
  const [now] = useState(() => new Date());
  const saved = useSaved();

  useEffect(() => {
    const params = new URLSearchParams();
    if (tab !== 'all') params.set('tab', tab);
    if (filters.length) params.set('f', filters.join(','));
    if (query.trim()) params.set('q', query.trim());
    if (view === 'map') params.set('view', 'map');
    const search = params.toString();
    history.replaceState(history.state, '', `${location.pathname}${search ? `?${search}` : ''}`);
  }, [tab, filters, query, view]);

  const visible = events.filter(event =>
    matchesTab(event, tab, now) && matchesFilters(event, filters, query));

  const title = query.trim() ? pl.feed.results : pl.feed.title;
  const filtered = filters.length > 0 || query.trim() !== '';
  const countLabel = (() => {
    const count = visible.length;
    const rest = count % 100;
    const word = count === 1 ? 'wydarzenie'
      : count % 10 >= 2 && count % 10 <= 4 && (rest < 12 || rest > 14) ? 'wydarzenia'
        : 'wydarzeń';
    return count === 0 ? pl.feed.emptyMap : `${count} ${word} w Kielcach`;
  })();

  function toggleFilter(key: string) {
    setFilters(current => current.includes(key)
      ? current.filter(item => item !== key)
      : [...current, key]);
  }

  function clear() {
    setFilters([]);
    setQuery('');
  }

  return (
    <>
      <AppHead
        view={view}
        onView={setView}
        searchOpen={searchOpen}
        onSearch={() => {
          setSearchOpen(current => !current);
          if (searchOpen) setQuery('');
        }}
      />

      {searchOpen && (
        <div className="search-row">
          <SearchIcon size={18} />
          <input
            autoFocus
            type="search"
            value={query}
            placeholder={pl.feed.search}
            aria-label={pl.feed.search}
            onChange={event => setQuery(event.target.value)}
          />
          {query && (
            <button type="button" className="search-clear" aria-label="Wyczyść" onClick={() => setQuery('')}>
              <CloseIcon size={16} />
            </button>
          )}
        </div>
      )}

      <nav className="date-tabs" aria-label="Zakres dat">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={tab === key ? 'is-active' : ''}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
        <span className="date-tabs__calendar" aria-hidden="true"><CalendarIcon size={20} /></span>
      </nav>

      {view !== 'map' && (
        <div className="section-head">
          <h1>{title}</h1>
          <FilterToggle open={chipsOpen} onClick={() => setChipsOpen(current => !current)} />
        </div>
      )}

      {view !== 'map' && chipsOpen && (
        <div className="chips" role="group" aria-label={pl.feed.filters}>
          {chipFilters.map(({ key, label }) => (
            <FilterChip key={key} icon={categoryIcons[key]} label={label} active={filters.includes(key)}
              onClick={() => toggleFilter(key)} />
          ))}
        </div>
      )}

      {view === 'map' ? (
        <div className="map-stage">
          <EventsMap events={visible} />
          <div className="map-stage__top">
            <div className="map-stage__bar">
              <p className="map-summary" aria-live="polite">{countLabel}</p>
              <FilterToggle open={chipsOpen} onClick={() => setChipsOpen(current => !current)} />
            </div>
            {chipsOpen && (
              <div className="chips" role="group" aria-label={pl.feed.filters}>
                {chipFilters.map(({ key, label }) => (
                  <FilterChip key={key} icon={categoryIcons[key]} label={label} active={filters.includes(key)}
                    onClick={() => toggleFilter(key)} />
                ))}
              </div>
            )}
          </div>
        </div>
      ) : visible.length === 0 ? (
        <div className="empty-state">
          <p>{query.trim() ? pl.feed.emptySearch : pl.feed.empty}</p>
          {filtered && <button type="button" className="secondary" onClick={clear}>{pl.feed.clear}</button>}
        </div>
      ) : (
        <div className="event-list">
          {visible.map(event => (
            <EventCard key={event.id} event={event} saved={saved.isSaved(event.id)} onToggle={saved.toggle} />
          ))}
        </div>
      )}
    </>
  );
}

function FilterChip({ icon: Icon, label, active, onClick }: {
  icon?: ComponentType<{ size?: number }>; label: string; active: boolean; onClick: () => void;
}) {
  return (
    <button type="button" className={`chip${active ? ' is-active' : ''}`} aria-pressed={active} onClick={onClick}>
      {Icon && <Icon size={16} />}
      {label}
    </button>
  );
}

function FilterToggle({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={`filter-toggle${open ? ' is-active' : ''}`}
      aria-label={pl.feed.filters}
      aria-expanded={open}
      onClick={onClick}
    >
      <SlidersIcon size={20} />
    </button>
  );
}
