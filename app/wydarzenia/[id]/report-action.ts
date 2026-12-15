'use server';

import { headers } from 'next/headers';
import { isId } from '../../../lib/access';
import { readText } from '../../../lib/event-input';
import { pl } from '../../../lib/pl';
import { createReport, reportVisitorKey } from '../../../lib/reports';
import type { ActionState, ReportReason } from '../../../lib/event-types';

export type ReportFormState = ActionState & { values?: { reason: string; comment: string } };

function isReportReason(value: string): value is ReportReason {
  return Object.hasOwn(pl.report.reasons, value);
}

export async function reportEvent(id: string, versionId: string, _previous: ReportFormState, data: FormData): Promise<ReportFormState> {
  if (!isId(id) || !isId(versionId)) return { error: 'reportUnavailable' };
  const reason = readText(data, 'reason');
  const comment = readText(data, 'comment');
  const values = { reason, comment };
  if (!isReportReason(reason)) return { error: 'reportReason', values };
  if (comment.includes('\0') || Array.from(comment).length > 1000) return { error: 'reportComment', values };

  const visitorKey = reportVisitorKey(await headers());
  if (!visitorKey) return { error: 'reportUnavailable', values };
  const result = await createReport(id, versionId, reason, comment, visitorKey);
  return result.sent ? result : { ...result, values };
}
