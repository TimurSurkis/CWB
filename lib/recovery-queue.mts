import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { parseJournal, type RecoveryJournalEntry, type RecoveryJournalLine } from './recovery-journal.mts';

type Queryable = Pick<PoolClient, 'query'>;

// The caller must pass the same transaction that changes the event or publisher.
// Callers serialize journalled changes using the shared application lock.
export async function queueRecoveryEntry(client: Queryable, entry: RecoveryJournalEntry) {
  const line: RecoveryJournalLine = { id: randomUUID(), origin: 'database', ...entry };
  parseJournal(`${JSON.stringify(line)}\n`);
  await client.query(
    'INSERT INTO recovery_journal_queue (id, entry) VALUES ($1, $2)',
    [line.id, JSON.stringify(line)],
  );
  return line;
}
