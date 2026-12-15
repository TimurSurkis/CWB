'use client';

import { useActionState } from 'react';
import { pl } from '../../../lib/pl';
import { Feedback } from '../../forms';
import type { FormAction } from '../../../lib/event-types';

export default function PublisherBlockForm({ action, blocked }: { action: FormAction; blocked: boolean }) {
  const [state, submit, pending] = useActionState(action, {});
  return (
    <form action={submit}>
      {!blocked && (
        <>
          <label>{pl.fields.reason}<textarea name="reason" maxLength={500} required rows={2} /></label>
          <label>{pl.moderation.blockThrough}<input type="date" name="through" /></label>
        </>
      )}
      <Feedback error={state.error} />
      <button className="secondary" disabled={pending}>
        {blocked ? pl.moderation.liftBlock : pl.moderation.block}
      </button>
    </form>
  );
}
