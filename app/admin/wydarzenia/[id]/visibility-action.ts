'use server';

import { redirect } from 'next/navigation';
import { isAdmin, isId } from '../../../../lib/access';
import { readText } from '../../../../lib/event-input';
import { changeEventVisibility, revokeManualViolation } from '../../../../lib/event-visibility';
import type { ActionState } from '../../../../lib/event-types';

export async function submitVisibility(id: string, reportId: string | null, _previous: ActionState, data: FormData): Promise<ActionState> {
  if (!isId(id) || !await isAdmin()) return { error: 'denied' };
  const outcome = data.get('outcome');
  if (outcome !== 'hide' && outcome !== 'restore' && outcome !== 'revoke') return { error: 'stale' };

  const actor = 'local-admin';
  let result;
  if (outcome === 'revoke') {
    const decisionId = readText(data, 'decisionId');
    if (!isId(decisionId)) return { error: 'stale' };
    result = await revokeManualViolation(id, decisionId, actor);
  } else {
    const hide = outcome === 'hide';
    const reason = readText(data, 'reason');
    if (reason.includes('\0') || Array.from(reason).length > 500) return { error: 'tooLong' };
    if (hide && !reportId && !reason) return { error: 'required' };
    result = await changeEventVisibility(id, { hide, reason, reportId: hide ? reportId : null, actor });
  }
  if (result.error) return result;
  redirect(`/admin/wydarzenia/${id}`);
}
