import { isDeepStrictEqual } from 'node:util';
import type { PoolClient } from 'pg';
import { appendJournalLine, readJournal, type RecoveryJournalLine } from './recovery-journal.mts';

type Queryable = Pick<PoolClient, 'query'>;

// Caller holds the common transaction lock until this function commits.
export async function copyQueuedRecoveryEntries(client: Queryable) {
  let journal: RecoveryJournalLine[];
  try {
    journal = await readJournal();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || process.env.NODE_ENV === 'production') throw error;
    journal = [];
  }
  const positions = new Map<string, number>();
  for (const [index, entry] of journal.entries()) {
    if (positions.has(entry.id)) throw new Error('Duplicate recovery journal entry');
    positions.set(entry.id, index);
  }
  const { rows } = await client.query<{
    id: string; entry: RecoveryJournalLine; copied_at: Date | null;
  }>('SELECT id, entry, copied_at FROM recovery_journal_queue ORDER BY sequence');
  let previous = -1;
  let missing = false;
  for (const row of rows) {
    const position = positions.get(row.id);
    if (position === undefined) {
      if (row.copied_at) throw new Error('A previously copied recovery entry is missing');
      missing = true;
    } else {
      if (missing || position <= previous || !isDeepStrictEqual(journal[position], row.entry)) {
        throw new Error('Recovery journal entries do not match the database');
      }
      previous = position;
    }
  }
  let copied = 0;
  for (const row of rows) {
    const position = positions.get(row.id);
    if (position === undefined) {
      await appendJournalLine(row.entry);
      positions.set(row.id, journal.length);
      journal.push(row.entry);
    }
    if (!row.copied_at) {
      await client.query('UPDATE recovery_journal_queue SET copied_at = clock_timestamp() WHERE id = $1', [row.id]);
      copied++;
    }
  }
  return copied;
}
