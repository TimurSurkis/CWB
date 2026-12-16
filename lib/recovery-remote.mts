import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseJournal } from './recovery-journal.mts';

const limits = ['--contimeout', '10s', '--timeout', '30s', '--max-duration', '60s',
  '--retries', '1', '--low-level-retries', '1'];

function childExit(child: ReturnType<typeof spawn>) {
  return new Promise<void>((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolve() : reject(new Error('External storage command failed')));
  });
}

// Returns false when the remote file is missing or unreadable. A readable file
// with different contents is an error for an append-only snapshot, but can be
// an expected replacement for the mutable index.
async function matchesRemote(
  command: string, target: string, contents: Buffer, digest: string, allowDifference = false,
) {
  const download = spawn(command, ['cat', ...limits, target], { stdio: ['ignore', 'pipe', 'ignore'] });
  const downloadDone = childExit(download);
  const hash = createHash('sha256');
  let bytes = 0;
  let tooLarge = false;
  const verify = (async () => {
    for await (const chunk of download.stdout!) {
      bytes += chunk.length;
      if (bytes > contents.length) {
        tooLarge = true;
        download.kill();
        return;
      }
      hash.update(chunk);
    }
  })();
  try {
    await Promise.all([verify, downloadDone]);
  } catch {
    if (tooLarge && !allowDifference) throw new Error('External journal copy has an unexpected size');
    return false;
  }
  if (tooLarge) return false;
  if (bytes !== contents.length || hash.digest('hex') !== digest) {
    if (allowDifference) return false;
    throw new Error('External journal copy does not match');
  }
  return true;
}

// Each snapshot has a content-derived name. No old snapshots are deleted.
// The caller must not interpret a successful upload as proof that the file
// contains actions still waiting in the database, or that it is the latest copy.
export async function uploadRecoverySnapshot(contents: Buffer, destination: string) {
  if (!destination || destination.startsWith('-') || /[\r\n\0]/.test(destination)) {
    throw new Error('Invalid recovery storage destination');
  }
  const entries = parseJournal(contents.toString('utf8'));
  if (entries.some(entry => entry.origin !== 'database')) {
    throw new Error('Old recovery records cannot be verified automatically');
  }
  const digest = createHash('sha256').update(contents).digest('hex');
  const base = destination.replace(/\/+$/, '');
  const target = `${base}/journal/${digest}.jsonl`;
  const command = process.env.RCLONE || 'rclone';
  if (!await matchesRemote(command, target, contents, digest)) {
    await uploadRemote(command, target, contents);
    if (!await matchesRemote(command, target, contents, digest, true)) {
      throw new Error('External journal copy does not match');
    }
  }
  // The index is replaced only after its journal snapshot is readable and checked.
  const index = buildRecoveryIndex(contents);
  const indexDigest = createHash('sha256').update(index).digest('hex');
  const indexTarget = `${base}/journal/index.json`;
  if (!await matchesRemote(command, indexTarget, index, indexDigest, true)) {
    await uploadRemote(command, indexTarget, index);
    if (!await matchesRemote(command, indexTarget, index, indexDigest, true)) {
      throw new Error('External journal index does not match');
    }
  }
  return { sha256: digest, bytes: contents.length, entries: entries.length };
}

async function uploadRemote(command: string, target: string, contents: Buffer) {
  const upload = spawn(command, ['rcat', ...limits, target], { stdio: ['pipe', 'ignore', 'ignore'] });
  const uploadDone = childExit(upload);
  await Promise.all([pipeline(Readable.from([contents]), upload.stdin!), uploadDone]);
}

function journalLines(text: string) {
  if (!text) return [];
  if (!text.endsWith('\n')) throw new Error('Incomplete recovery journal');
  const lines = text.slice(0, -1).split('\n');
  if (lines.some(line => !line.trim())) throw new Error('Invalid recovery journal line');
  return lines;
}

export function buildRecoveryIndex(contents: Buffer) {
  const text = contents.toString('utf8');
  const entries = parseJournal(text);
  const lines = journalLines(text);
  if (lines.length !== entries.length) throw new Error('Invalid recovery journal');
  return Buffer.from(`${JSON.stringify({
    version: 1,
    sha256: createHash('sha256').update(contents).digest('hex'),
    bytes: contents.length,
    entries: lines.length,
  })}\n`);
}

export function verifyRecoveryJournalIndex(journal: Buffer, indexText: string) {
  let index: { version?: unknown; sha256?: unknown; bytes?: unknown; entries?: unknown };
  try {
    index = JSON.parse(indexText) as typeof index;
  } catch {
    throw new Error('Invalid recovery journal index');
  }
  if (!index || typeof index !== 'object' || index.version !== 1 ||
      typeof index.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(index.sha256) ||
      typeof index.bytes !== 'number' || !Number.isInteger(index.bytes) || index.bytes < 0 ||
      typeof index.entries !== 'number' || !Number.isInteger(index.entries) || index.entries < 0) {
    throw new Error('Invalid recovery journal index');
  }
  const text = journal.toString('utf8');
  const lines = journalLines(text);
  const entries = parseJournal(text);
  if (lines.length !== entries.length) throw new Error('Invalid recovery journal');
  if (lines.length < index.entries) throw new Error('Recovery journal is older than its index');
  let prefixBytes = 0;
  for (let position = 0; position < index.entries; position++) {
    prefixBytes += Buffer.byteLength(lines[position]) + 1;
  }
  if (prefixBytes !== index.bytes || journal.length < index.bytes ||
      createHash('sha256').update(journal.subarray(0, index.bytes)).digest('hex') !== index.sha256) {
    throw new Error('Recovery journal does not match its index');
  }
  return entries;
}
