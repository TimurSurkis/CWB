'use server';

import { redirect } from 'next/navigation';
import { currentAdmin, isId } from '../../../../lib/access';
import { decideReport } from '../../../../lib/reports';
import type { ActionState } from '../../../../lib/event-types';

export async function submitReportDecision(id: string, _previous: ActionState, data: FormData): Promise<ActionState> {
  const admin = await currentAdmin();
  if (!isId(id) || !admin) return { error: 'denied' };
  const outcome = data.get('outcome');
  if (outcome !== 'confirmed' && outcome !== 'rejected' && outcome !== 'reopened') return { error: 'stale' };
  const result = await decideReport(id, outcome, outcome === 'reopened' ? 'confirmed' : 'pending', admin.actor);
  if (result.error) return result;
  redirect(`/admin/zgloszenia/${id}`);
}
