'use server';

import { redirect } from 'next/navigation';
import { isAdmin, isId } from '../../../../lib/access';
import { readText } from '../../../../lib/event-input';
import { changeEventVisibility, revokeManualViolation } from '../../../../lib/event-visibility';

export async function submitVisibility(id, reportId, _previous, data) {
  if (!isId(id) || !await isAdmin()) return { error: 'denied' };
  const outcome = data.get('outcome');
  if (!['hide', 'restore', 'revoke'].includes(outcome)) return { error: 'stale' };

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
