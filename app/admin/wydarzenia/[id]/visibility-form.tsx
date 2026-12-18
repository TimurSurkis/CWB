'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { pl } from '../../../../lib/pl';
import { CloseIcon } from '../../../ui/icons';
import type { FormAction } from '../../../../lib/event-types';

export default function VisibilityForm({ action, outcome, reportId, decisionId }: {
  action: FormAction; outcome: 'hide' | 'restore' | 'revoke'; reportId?: string | null; decisionId?: string;
}) {
  const [state, submit, pending] = useActionState(action, {});
  const [sheetOpen, setSheetOpen] = useState(false);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!sheetOpen) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    reasonRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setSheetOpen(false);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [sheetOpen]);

  if (outcome === 'revoke') {
    return (
      <form action={submit} className="visibility-revoke">
        {decisionId && <input type="hidden" name="decisionId" value={decisionId} />}
        {state.error && <p className="error" role="alert">{pl.errors[state.error]}</p>}
        <button type="submit" name="outcome" value="revoke" className="visibility-revoke__button" disabled={pending}>
          {pl.visibility.reopen}
        </button>
      </form>
    );
  }

  const hide = outcome === 'hide';
  const hideFromReport = hide && Boolean(reportId);
  const label = hideFromReport ? pl.visibility.hideFromReport : pl.visibility[outcome];
  const reasonRequired = hide && !reportId;
  const reasonError = state.errors?.reason;

  if (!hide) {
    return (
      <form action={submit} className="admin-decision">
        <div className="admin-detail-actions admin-detail-actions--single">
          {state.error && <p className="admin-detail-actions__error" role="alert">{pl.errors[state.error]}</p>}
          <button type="submit" name="outcome" value={outcome} data-outcome={outcome} disabled={pending}>
            {label}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form action={submit} className="admin-decision">
      <div className="admin-detail-actions admin-detail-actions--single">
        <button type="button" data-outcome="hide" onClick={() => setSheetOpen(true)} disabled={pending}>
          {label}
        </button>
      </div>
      {sheetOpen && (
        <div className="admin-sheet-backdrop" onClick={() => setSheetOpen(false)}>
          <section
            className="admin-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="visibility-sheet-title"
            onClick={event => event.stopPropagation()}
          >
            <header className="admin-sheet__head">
              <h2 id="visibility-sheet-title">{label}</h2>
              <button
                type="button"
                className="admin-sheet__close"
                aria-label={pl.eventView.close}
                onClick={() => setSheetOpen(false)}
              >
                <CloseIcon size={20} />
              </button>
            </header>
            <label className="admin-decision__reason">
              <span className="admin-decision__label">
                {pl.fields.reason}
                {reasonRequired && <span className="admin-decision__hint"> ({pl.visibility.reasonRequired})</span>}
              </span>
              <textarea
                ref={reasonRef}
                name="reason"
                rows={3}
                maxLength={500}
                placeholder={pl.visibility.reasonPlaceholder}
                aria-invalid={Boolean(state.error ?? reasonError)}
              />
            </label>
            {state.error && <p className="error" role="alert">{pl.errors[state.error]}</p>}
            {reasonError && <p className="error" role="alert">{pl.errors[reasonError]}</p>}
            <button type="submit" name="outcome" value="hide" className="admin-sheet__submit" disabled={pending}>
              {label}
            </button>
          </section>
        </div>
      )}
    </form>
  );
}
