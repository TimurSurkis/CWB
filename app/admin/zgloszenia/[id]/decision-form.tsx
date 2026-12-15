'use client';

import { useActionState } from 'react';
import { pl } from '../../../../lib/pl';
import { Feedback } from '../../../forms';
import type { FormAction } from '../../../../lib/event-types';

export default function ReportDecision({ action, reopen }: { action: FormAction; reopen: boolean }) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit}>
      <Feedback error={state.error} />
      <div className="actions">
        {reopen ? (
          <button name="outcome" value="reopened" disabled={pending}>{pl.report.reopen}</button>
        ) : (
          <>
            <button name="outcome" value="confirmed" disabled={pending}>{pl.report.confirm}</button>
            <button name="outcome" value="rejected" className="secondary" disabled={pending}>{pl.report.reject}</button>
          </>
        )}
      </div>
    </form>
  );
}
