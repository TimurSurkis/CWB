import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { parseJournal, recoveryJournalPath } from '../lib/recovery-journal.mts';
import { syncBackupRemote, validateBackupRemote } from '../lib/backup-remote.mts';

const database = process.env.DUMP_DATABASE_URL || process.env.DATABASE_URL;
const backupRoot = process.env.BACKUP_DIR ? resolve(process.env.BACKUP_DIR) : null;
const backupRemote = process.env.BACKUP_REMOTE ? validateBackupRemote(process.env.BACKUP_REMOTE) : null;
const photosDir = resolve(process.env.PHOTOS_DIR || join(process.cwd(), 'data', 'photos'));
const keep = Number(process.env.BACKUP_KEEP || 7);

if (!database) throw new Error('DATABASE_URL is required');
if (!backupRoot) throw new Error('BACKUP_DIR is required (use a mounted external location in production)');
if (!Number.isInteger(keep) || keep < 1) throw new Error('BACKUP_KEEP must be a positive integer');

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

async function dumpDatabase(path: string, url: string) {
  const child = spawn(process.env.PG_DUMP || 'pg_dump', [
    '--format=custom', '--no-owner', '--no-privileges', `--dbname=${url}`,
  ], { stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = new Promise<void>((resolvePromise, reject) => {
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolvePromise() : reject(new Error(`pg_dump exited with ${code}`)));
  });
  await Promise.all([pipeline(child.stdout, createWriteStream(path)), exited]);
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

async function rotate() {
  const daily = join(backupRoot!, 'daily');
  await mkdir(daily, { recursive: true });
  const names = (await readdir(daily, { withFileTypes: true }))
    .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
    .map(entry => entry.name)
    .sort();
  for (const name of names.slice(0, Math.max(0, names.length - keep))) {
    await rm(join(daily, name), { recursive: true, force: true });
  }
  return names.slice(-keep);
}

const stamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
const daily = join(backupRoot, 'daily');
const target = join(daily, stamp);
const temporary = join(daily, `.tmp-${stamp}`);
await mkdir(temporary, { recursive: true });

try {
  const dump = join(temporary, 'database.dump');
  await dumpDatabase(dump, database!);

  const photos = join(temporary, 'photos.tar.gz');
  await mkdir(photosDir, { recursive: true });
  await run('tar', ['-czf', photos, '-C', photosDir, '.']);

  const journalFile = recoveryJournalPath();
  const journal = await readFile(journalFile);
  parseJournal(journal.toString('utf8'));
  await writeFile(join(temporary, 'journal.jsonl'), journal, { mode: 0o600 });

  const manifest = {
    createdAt: new Date().toISOString(),
    database: { name: 'database.dump', bytes: (await stat(dump)).size, sha256: await hashFile(dump) },
    photos: { name: 'photos.tar.gz', bytes: (await stat(photos)).size, sha256: await hashFile(photos) },
    journal: {
      name: 'journal.jsonl', bytes: journal.length,
      sha256: createHash('sha256').update(journal).digest('hex'),
    },
  };
  await writeFile(join(temporary, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  await rename(temporary, target);
  const kept = await rotate();
  const remote = backupRemote
    ? await syncBackupRemote({ sourceDir: target, stamp, remoteRoot: backupRemote, keep })
    : null;
  console.log(JSON.stringify({
    backup: target, kept, ...(remote ? { remote: remote.target, remoteRemoved: remote.removed } : {}),
  }));
} catch (error) {
  await rm(temporary, { recursive: true, force: true });
  throw error;
}
