'use client';

import Link from 'next/link';
import { useState } from 'react';
import { pl } from '../../lib/pl';
import { useSaved } from './saved';
import { BookmarkIcon, ChevronLeftIcon, ShareIcon } from './icons';

export function EventTop({ id, title }: { id: string; title: string }) {
  const { isSaved, toggle } = useSaved();
  const [note, setNote] = useState('');
  const saved = isSaved(id);

  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setNote(pl.eventView.copied);
      setTimeout(() => setNote(''), 2500);
    } catch {
      setNote('');
    }
  }

  return (
    <header className="event-head">
      <Link className="event-back" href="/">
        <ChevronLeftIcon size={22} />
        {pl.eventView.back}
      </Link>
      <div className="event-head__actions">
        <button type="button" className="icon-button" aria-label={pl.eventView.share} onClick={share}>
          <ShareIcon size={20} />
        </button>
        <button
          type="button"
          className={`icon-button${saved ? ' is-saved' : ''}`}
          aria-pressed={saved}
          aria-label={saved ? 'Usuń z zapisanych' : 'Zapisz wydarzenie'}
          onClick={() => toggle(id)}
        >
          <BookmarkIcon filled={saved} size={20} />
        </button>
      </div>
      {note && <p className="event-note" role="status">{note}</p>}
    </header>
  );
}

export function EventSaveBar({ id }: { id: string }) {
  const { isSaved, toggle } = useSaved();
  const saved = isSaved(id);
  return (
    <div className="event-cta">
      <button
        type="button"
        className={saved ? 'is-saved' : ''}
        aria-pressed={saved}
        onClick={() => toggle(id)}
      >
        <BookmarkIcon filled={saved} size={20} />
        {saved ? pl.eventView.saved : pl.eventView.save}
      </button>
    </div>
  );
}
