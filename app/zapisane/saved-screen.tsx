'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { pl } from '../../lib/pl';
import AppHead from '../ui/app-head';
import EventCard from '../ui/event-card';
import EventsMap from '../ui/events-map';
import { matchesFilters, type FeedView } from '../ui/matching';
import type { PresentedEvent, SavedEventsResponse } from '../../lib/presentation';
import { useSaved } from '../ui/saved';
import { CloseIcon, SearchIcon } from '../ui/icons';

export default function SavedScreen() {
  const { ids, isSaved, toggle } = useSaved();
  const [events, setEvents] = useState<PresentedEvent[] | null>(null);
  const [error, setError] = useState(false);
  const [view, setView] = useState<FeedView>('list');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const key = ids.join(',');

  useEffect(() => {
    if (!key) {
      setEvents([]);
      return;
    }
    let active = true;
    const controller = new AbortController();
    setError(false);
    fetch(`/api/wydarzenia?ids=${encodeURIComponent(key)}`, { signal: controller.signal })
      .then((response): Promise<SavedEventsResponse> => {
        if (!response.ok) throw new Error('saved events');
        return response.json();
      })
      .then(data => {
        if (active) setEvents(data.events ?? []);
      })
      .catch(() => {
        if (active && !controller.signal.aborted) setError(true);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [key]);

  const visible = (events ?? []).filter(event => matchesFilters(event, [], query));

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

      <div className="section-head">
        <h1>{pl.feed.savedTitle}</h1>
      </div>

      {error ? (
        <div className="empty-state"><p>{pl.feed.loadError}</p></div>
      ) : events === null ? (
        <div className="empty-state"><p>{pl.feed.loading}</p></div>
      ) : ids.length === 0 ? (
        <div className="empty-state">
          <p>{pl.feed.emptySaved}</p>
          <Link className="secondary" href="/">{pl.nav.discover}</Link>
        </div>
      ) : visible.length === 0 ? (
        <div className="empty-state">
          <p>{pl.feed.emptySearch}</p>
          <button type="button" className="secondary" onClick={() => setQuery('')}>{pl.feed.clear}</button>
        </div>
      ) : view === 'map' ? (
        <EventsMap events={visible} />
      ) : (
        <div className="event-list">
          {visible.map(event => (
            <EventCard key={event.id} event={event} saved={isSaved(event.id)} onToggle={toggle} />
          ))}
        </div>
      )}
    </>
  );
}
