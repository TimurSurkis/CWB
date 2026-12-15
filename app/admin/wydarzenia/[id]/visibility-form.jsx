'use client';

import { useActionState } from 'react';
import { pl } from '../../../../lib/pl';
import { Feedback } from '../../../forms';

export default function VisibilityForm({ action, outcome, reportId, decisionId }) {
  const [state, submit, pending] = useActionState(action, {});
  const label = outcome === 'hide' && reportId ? pl.visibility.hideFromReport : pl.visibility[outcome];
  return (
    <form action={submit}>
      {outcome === 'hide' && !reportId && (
        <label>{pl.fields.reason}<textarea name="reason" maxLength={500} required rows={2} /></label>
      )}
      {decisionId && <input type="hidden" name="decisionId" value={decisionId} />}
      <Feedback error={state.error} />
      <button name="outcome" value={outcome} className="secondary" disabled={pending}>{label}</button>
    </form>
  );
}
