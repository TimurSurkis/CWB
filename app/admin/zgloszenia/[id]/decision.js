'use server';

import { redirect } from 'next/navigation';
import { isAdmin, isId } from '../../../../lib/access';
import { decideReport } from '../../../../lib/reports';

export async function submitReportDecision(id, _previous, data) {
  if (!isId(id) || !await isAdmin()) return { error: 'denied' };
  const outcome = data.get('outcome');
  if (!['confirmed', 'rejected', 'reopened'].includes(outcome)) return { error: 'stale' };
  const result = await decideReport(id, outcome, outcome === 'reopened' ? 'confirmed' : 'pending', 'local-admin');
  if (result.error) return result;
  redirect(`/admin/zgloszenia/${id}`);
}
