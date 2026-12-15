'use server';

import { headers } from 'next/headers';
import { isId } from '../../../lib/access';
import { readText } from '../../../lib/event-input';
import { pl } from '../../../lib/pl';
import { createReport, reportVisitorKey } from '../../../lib/reports';

export async function reportEvent(id, versionId, _previous, data) {
  if (!isId(id) || !isId(versionId)) return { error: 'reportUnavailable' };
  const reason = readText(data, 'reason');
  const comment = readText(data, 'comment');
  const values = { reason, comment };
  if (!Object.hasOwn(pl.report.reasons, reason)) return { error: 'reportReason', values };
  if (comment.includes('\0') || Array.from(comment).length > 1000) return { error: 'reportComment', values };

  const visitorKey = reportVisitorKey(await headers());
  if (!visitorKey) return { error: 'reportUnavailable', values };
  const result = await createReport(id, versionId, reason, comment, visitorKey);
  return result.sent ? result : { ...result, values };
}
