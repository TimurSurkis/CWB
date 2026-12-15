import pg from 'pg';
import { deletePublisherById } from '../lib/publisher-deletion.mts';
import { publisherRecoveryKey } from '../lib/recovery-journal.mts';
import { queueRecoveryEntry } from '../lib/recovery-queue.mts';

const email = process.argv[2]?.trim();
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
if (!email) {
  console.error('Usage: npm run delete:publisher -- <email>');
  process.exit(1);
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query('BEGIN');
  await db.query('SELECT pg_advisory_xact_lock(2661011, 3)');
  const { rows: [publisher] } = await db.query<{ id: string }>(
    'SELECT id FROM publishers WHERE lower(email) = lower($1)',
    [email],
  );
  if (!publisher) {
    await db.query('ROLLBACK');
    console.error('No publisher with this email');
    process.exitCode = 1;
  } else {
    const result = await deletePublisherById(db, publisher.id);
    const { rows: [deleted] } = await db.query<{ deletion_requested_at: Date }>(
      'SELECT deletion_requested_at FROM publishers WHERE id = $1',
      [publisher.id],
    );
    await queueRecoveryEntry(db, {
      action: 'publisher.delete',
      publisher: publisherRecoveryKey(email),
      publisherId: publisher.id,
      at: deleted.deletion_requested_at.toISOString(),
    });
    await db.query('COMMIT');
    console.log(JSON.stringify({ deleted: true, ...result }));
  }
} catch (error) {
  await db.query('ROLLBACK').catch(() => {});
  throw error;
} finally {
  await db.end();
}
