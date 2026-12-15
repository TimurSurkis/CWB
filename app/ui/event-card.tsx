'use client';

import Link from 'next/link';
import { BookmarkIcon } from './icons';
import type { PresentedEvent } from '../../lib/presentation';

export default function EventCard({ event, saved = false, onToggle }: {
  event: PresentedEvent; saved?: boolean; onToggle: (id: string) => void;
}) {
  return (
    <article className="event-card">
      <div className="event-card__media">
        <Link className="event-card__image" href={`/wydarzenia/${event.id}`} tabIndex={-1} aria-hidden="true">
          {event.photo ? (
            <img src={`/foto/${event.photo}`} alt="" width="907" height="525" loading="lazy" />
          ) : (
            <span className="event-card__fallback">
              <span className="event-card__day">{event.dayNumber}</span>
              <span className="event-card__month">{event.monthLabel}</span>
            </span>
          )}
        </Link>
        <span className="event-card__badge">{event.cancelled ? 'Odwołane' : event.free ? 'Wstęp wolny' : event.categoryLabel}</span>
        <button
          type="button"
          className={`event-card__save${saved ? ' is-saved' : ''}`}
          aria-pressed={saved}
          aria-label={saved ? 'Usuń z zapisanych' : 'Zapisz wydarzenie'}
          onClick={() => onToggle(event.id)}
        >
          <BookmarkIcon filled={saved} size={20} />
        </button>
      </div>
      <div className="event-card__body">
        <h2><Link href={`/wydarzenia/${event.id}`}>{event.title}</Link></h2>
        <p className="event-card__meta">
          <span className="event-card__when">{event.timeLabel}</span>
          {event.venue && <> · <span>{event.venue}</span></>}
        </p>
      </div>
    </article>
  );
}
