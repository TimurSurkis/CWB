import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import pg from 'pg';
import { holdRecoveredActivity, replayEntries } from '../lib/recovery-replay.mts';
import { parseJournal } from '../lib/recovery-journal.mts';

const source = process.env.RESTORE_BACKUP ? resolve(process.env.RESTORE_BACKUP) : null;
const database = process.env.RESTORE_DATABASE_URL;
const dumpDatabase = process.env.RESTORE_DUMP_DATABASE_URL || database;
const photosDir = process.env.RESTORE_PHOTOS_DIR ? resolve(process.env.RESTORE_PHOTOS_DIR) : null;
const journalTarget = process.env.RESTORE_JOURNAL_PATH ? resolve(process.env.RESTORE_JOURNAL_PATH) : null;
const journalSource = process.env.RESTORE_JOURNAL_SOURCE ? resolve(process.env.RESTORE_JOURNAL_SOURCE) : null;

if (!source) throw new Error('RESTORE_BACKUP is required (a directory produced by npm run backup)');
if (!database) throw new Error('RESTORE_DATABASE_URL is required');
if (!photosDir) throw new Error('RESTORE_PHOTOS_DIR is required');
if (!journalTarget) throw new Error('RESTORE_JOURNAL_PATH is required');
if (!journalSource) throw new Error('RESTORE_JOURNAL_SOURCE must point to the complete current journal');
if (journalTarget === journalSource) throw new Error('Journal source and target must be different files');

function run(command: string, args: string[]) {
  return new Promise<void>((resolvePromise, reject) => {
    const child = spawn(command, args, { stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', code => {
      if (code === 0) resolvePromise();
      else reject(new Error(`${command} exited with ${code}`));
    });
  });
}

async function restoreDump(path: string, url: string) {
  const child = spawn(process.env.PG_RESTORE || 'pg_restore', [
    '--exit-on-error', '--no-owner', '--no-privileges', '--dbname', url,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });
  const exited = new Promise<void>((resolvePromise, reject) => {
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolvePromise() : reject(new Error(`pg_restore exited with ${code}`)));
  });
  await Promise.all([pipeline(createReadStream(path), child.stdin), exited]);
}

async function hashFile(path: string) {
  const hash = createHash('sha256');
  await new Promise<void>((resolvePromise, reject) => {
    const stream = createReadStream(path);
    stream.on('data', chunk => hash.update(chunk));
    stream.once('error', reject);
    stream.once('end', resolvePromise);
  });
  return hash.digest('hex');
}

type Manifest = {
  database: { name: string; sha256: string };
  photos: { name: string; sha256: string };
  journal: { name: string; sha256: string };
};

const manifest = JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8')) as Manifest;
for (const part of [manifest.database, manifest.photos, manifest.journal]) {
  const actual = await hashFile(join(source, part.name));
  if (actual !== part.sha256) throw new Error(`Checksum mismatch for ${part.name}`);
}
const snapshot = await readFile(join(source, manifest.journal.name));
const journal = await readFile(journalSource);
parseJournal(snapshot.toString('utf8'));
const entries = parseJournal(journal.toString('utf8'));
if (!journal.subarray(0, snapshot.length).equals(snapshot)) {
  throw new Error('Current journal does not contain the backup journal as a prefix');
}
try {
  await access(journalTarget);
  throw new Error('RESTORE_JOURNAL_PATH must not already exist');
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}
await mkdir(photosDir, { recursive: true });
if ((await readdir(photosDir)).length) throw new Error('RESTORE_PHOTOS_DIR must be empty');

const db = new pg.Client({ connectionString: database });
await db.connect();
let summary: Record<string, number>;
try {
  const { rows: [state] } = await db.query<{ tables: number }>(`
    SELECT count(*)::int AS tables FROM pg_tables WHERE schemaname = 'public'
  `);
  if (state.tables !== 0) throw new Error('RESTORE_DATABASE_URL must point to an empty database');

  await restoreDump(join(source, manifest.database.name), dumpDatabase!);

  await run('tar', ['-xzf', join(source, manifest.photos.name), '-C', photosDir]);

  await mkdir(dirname(journalTarget), { recursive: true });
  await writeFile(journalTarget, journal, { mode: 0o600, flag: 'wx' });

  await db.query('BEGIN');
  await db.query('SELECT pg_advisory_xact_lock(2661011, 3)');
  const held = await holdRecoveredActivity(db);
  const replayed = await replayEntries(db, entries);
  await db.query('COMMIT');
  summary = { ...held, ...replayed, journalEntries: entries.length };
  console.log(JSON.stringify({
    ...summary, backup: source, photos: photosDir, journal: journalTarget,
  }));
} catch (error) {
  await db.query('ROLLBACK').catch(() => {});
  throw error;
} finally {
  await db.end();
}
