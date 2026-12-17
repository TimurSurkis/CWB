'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { pl } from '../../lib/pl';
import { useSaved } from './saved';
import { BookmarkIcon, ChevronLeftIcon, CloseIcon, FlagIcon, ShareIcon } from './icons';
import ThemeToggle from './theme-toggle';
import ReportForm from '../wydarzenia/[id]/report-form';
import type { ReportFormState } from '../wydarzenia/[id]/report-action';

export function EventTop({ id, title, reportAction }: {
  id: string; title: string;
  reportAction: (previous: ReportFormState, data: FormData) => Promise<ReportFormState>;
}) {
  const [note, setNote] = useState('');
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    if (!reportOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setReportOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [reportOpen]);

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
    <>
      <header className="event-head">
        <Link className="event-back" href="/">
          <ChevronLeftIcon size={22} />
          {pl.eventView.back}
        </Link>
        <div className="event-head__actions">
          <ThemeToggle surface="public" />
          <button type="button" className="icon-button" aria-label={pl.eventView.share} onClick={share}>
            <ShareIcon size={20} />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={pl.report.title}
            onClick={() => setReportOpen(true)}
          >
            <FlagIcon size={20} />
          </button>
        </div>
        {note && <p className="event-note" role="status">{note}</p>}
      </header>

      {reportOpen && (
        <div className="report-backdrop" onClick={() => setReportOpen(false)}>
          <section
            className="report-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-sheet-title"
            onClick={event => event.stopPropagation()}
          >
            <header className="report-sheet__head">
              <h2 id="report-sheet-title">{pl.report.title}</h2>
              <button
                type="button"
                className="icon-button"
                aria-label={pl.eventView.close}
                onClick={() => setReportOpen(false)}
              >
                <CloseIcon size={20} />
              </button>
            </header>
            <ReportForm eventId={id} action={reportAction} />
          </section>
        </div>
      )}
    </>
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
