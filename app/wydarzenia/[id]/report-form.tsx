'use client';

import { useActionState } from 'react';
import { pl } from '../../../lib/pl';
import { Feedback } from '../../forms';

import type { ReportFormState } from './report-action';

export default function ReportForm({ action, eventId }: {
  action: (previous: ReportFormState, data: FormData) => Promise<ReportFormState>;
  eventId: string;
}) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <details className="event-manage" open={state.sent || Boolean(state.error) || undefined}>
      <summary>{pl.report.title}</summary>
      {state.sent ? <p role="status">{pl.report.sent}</p> : (
        <form action={submit}>
          <label>
            {pl.report.reason}
            <select name="reason" required defaultValue={state.values?.reason ?? ''}>
              <option value="" disabled>{pl.report.choose}</option>
              {Object.entries(pl.report.reasons).map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </label>
          <label>
            {pl.report.comment}
            <textarea name="comment" rows={3} maxLength={1000} defaultValue={state.values?.comment ?? ''} />
          </label>
          <Feedback error={state.error} />
          {state.error === 'reportStale' ? (
            <a href={`/wydarzenia/${eventId}`}>{pl.report.refresh}</a>
          ) : (
            <button className="secondary" disabled={pending}>{pl.report.send}</button>
          )}
        </form>
      )}
    </details>
  );
}
