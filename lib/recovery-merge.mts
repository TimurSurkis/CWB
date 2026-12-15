import { isDeepStrictEqual } from 'node:util';
import type { RecoveryJournalLine } from './recovery-journal.mts';

// The database copy already includes its own committed actions. Only journal
// entries absent from the database backup are replayed.
export function prepareRecoveryReplay(journal: RecoveryJournalLine[], queued: RecoveryJournalLine[]) {
  const positions = new Map<string, number>();
  for (const [index, entry] of journal.entries()) {
    if (entry.origin !== 'database') {
      throw new Error('Legacy recovery journal entries cannot be verified automatically');
    }
    if (positions.has(entry.id)) throw new Error('Duplicate recovery journal entry');
    positions.set(entry.id, index);
  }
  const ids = new Set<string>();
  let previous = -1;
  let missing = false;
  const notCopied: RecoveryJournalLine[] = [];
  for (const entry of queued) {
    if (entry.origin !== 'database' || ids.has(entry.id)) throw new Error('Invalid recovery queue');
    ids.add(entry.id);
    const position = positions.get(entry.id);
    if (position === undefined) {
      missing = true;
      notCopied.push(entry);
    } else {
      if (missing || position <= previous || !isDeepStrictEqual(journal[position], entry)) {
        throw new Error('Recovery journal entries do not match the database backup');
      }
      previous = position;
    }
  }
  if (missing && previous !== journal.length - 1) {
    throw new Error('Recovery journal is missing entries before later actions');
  }
  return {
    journal: [...journal, ...notCopied],
    replay: journal.filter(entry => !ids.has(entry.id)),
  };
}
