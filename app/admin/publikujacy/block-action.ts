'use server';

import { Temporal } from '@js-temporal/polyfill';
import { redirect } from 'next/navigation';
import { currentAdmin, isId } from '../../../lib/access';
import { readText } from '../../../lib/event-input';
import { blockPublisher, liftPublisherBlock } from '../../../lib/publisher-blocks';
import type { ActionState } from '../../../lib/event-types';

export async function submitPublisherBlock(id: string, blockId: string | null, _previous: ActionState, data: FormData): Promise<ActionState> {
  const admin = await currentAdmin();
  if (!isId(id) || !admin) return { error: 'denied' };
  const actor = admin.actor;
  let result;
  if (blockId) {
    if (!isId(blockId)) return { error: 'stale' };
    result = await liftPublisherBlock(id, blockId, actor);
  } else {
    const reason = readText(data, 'reason');
    const through = readText(data, 'through');
    if (!reason) return { error: 'required' };
    if (reason.includes('\0') || Array.from(reason).length > 500) return { error: 'tooLong' };
    if (through) {
      try {
        if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(through)) return { error: 'blockInvalidDate' };
        Temporal.PlainDate.from(through);
      } catch {
        return { error: 'blockInvalidDate' };
      }
    }
    result = await blockPublisher(id, reason, through || null, actor);
  }
  if (result.error) return result;
  redirect('/admin/publikujacy');
}
