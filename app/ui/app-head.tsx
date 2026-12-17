'use client';

import Link from 'next/link';
import { pl } from '../../lib/pl';
import { CloseIcon, ListIcon, MapPinIcon, SearchIcon } from './icons';
import ThemeToggle from './theme-toggle';
import type { FeedView } from './matching';

export default function AppHead({ view, onView, searchOpen, onSearch }: {
  view: FeedView; onView: (view: FeedView) => void; searchOpen: boolean; onSearch: () => void;
}) {
  return (
    <header className="app-head">
      <Link className="logo" href="/" aria-label="Wydarzenia Kielce">
        <span className="logo-dot" aria-hidden="true" />
      </Link>
      <div className="segmented" role="group" aria-label="Widok listy">
        <button
          type="button"
          className={view === 'list' ? 'is-active' : ''}
          aria-pressed={view === 'list'}
          aria-label="Widok listy"
          onClick={() => onView('list')}
        >
          <ListIcon size={20} />
        </button>
        <button
          type="button"
          className={view === 'map' ? 'is-active' : ''}
          aria-pressed={view === 'map'}
          aria-label="Widok mapy"
          onClick={() => onView('map')}
        >
          <MapPinIcon size={20} />
        </button>
      </div>
      <div className="app-head__actions">
        <button
          type="button"
          className="icon-button"
          aria-label={searchOpen ? 'Zamknij wyszukiwanie' : pl.feed.search}
          aria-expanded={searchOpen}
          onClick={onSearch}
        >
          {searchOpen ? <CloseIcon size={20} /> : <SearchIcon size={21} />}
        </button>
        <ThemeToggle surface="public" />
      </div>
    </header>
  );
}
