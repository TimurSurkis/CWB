'use client';

import { useActionState, useEffect, useRef, useState } from 'react';
import { pl } from '../../../lib/pl';
import { CloseIcon } from '../../ui/icons';
import type { FormAction } from '../../../lib/event-types';

export default function AdminDecisionForm({ action, canDecide }: { action: FormAction; canDecide: boolean }) {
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
  if (!canDecide) return null;
  const reasonError = state.errors?.reason;
  return (
    <form action={submit} className="admin-decision">
      <div className="admin-detail-actions">
        <button type="button" data-outcome="rejected" onClick={() => setSheetOpen(true)} disabled={pending}>
          {pl.adminDetail.reject}
        </button>
        <button type="submit" name="outcome" value="published" disabled={pending}>{pl.adminDetail.approve}</button>
      </div>
      {sheetOpen && (
        <div className="admin-sheet-backdrop" onClick={() => setSheetOpen(false)}>
          <section
            className="admin-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-sheet-title"
            onClick={event => event.stopPropagation()}
          >
            <header className="admin-sheet__head">
              <h2 id="reject-sheet-title">{pl.adminDetail.rejectTitle}</h2>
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
                {pl.adminDetail.rejectReason}
                <span className="admin-decision__hint"> ({pl.adminDetail.rejectRequired})</span>
              </span>
              <textarea
                ref={reasonRef}
                name="reason"
                rows={3}
                maxLength={500}
                placeholder={pl.adminDetail.rejectPlaceholder}
                aria-invalid={Boolean(reasonError)}
              />
            </label>
            {state.error && <p className="error" role="alert">{pl.errors[state.error]}</p>}
            {reasonError && <p className="error" role="alert">{pl.errors[reasonError]}</p>}
            <button type="submit" name="outcome" value="rejected" className="admin-sheet__submit" disabled={pending}>
              {pl.adminDetail.reject}
            </button>
          </section>
        </div>
      )}
    </form>
  );
}
