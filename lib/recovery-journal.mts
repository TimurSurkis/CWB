import { createHmac } from 'node:crypto';
import { access, mkdir, open, readFile, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

export type RecoveryJournalEntry =
  | { action: 'event.cancel'; eventId: string; at: string }
  | { action: 'event.visibility'; eventId: string; visible: boolean; at: string }
  | { action: 'publisher.block'; publisher: string; blockId: string; events: string[]; at: string; endsAt: string | null }
  | { action: 'publisher.unblock'; publisher: string; blockId: string; at: string }
  | { action: 'publisher.delete'; publisher: string; publisherId: string; at: string };

export type RecoveryJournalLine = RecoveryJournalEntry & { id: string; origin?: 'database' };

const localSecret = 'local-development-recovery-journal-secret';

export function recoveryJournalPath() {
  return process.env.RECOVERY_JOURNAL_PATH
    ? resolve(process.env.RECOVERY_JOURNAL_PATH)
    : join(process.cwd(), 'data', 'recovery-journal.jsonl');
}

function recoverySecret() {
  const secret = process.env.RECOVERY_HASH_SECRET || process.env.REPORT_RATE_SECRET
    || (process.env.NODE_ENV !== 'production' ? localSecret : null);
  if (!secret || secret.length < 32) {
    throw new Error('RECOVERY_HASH_SECRET must contain at least 32 characters');
  }
  return secret;
}

// A stable publisher identifier without storing the email. The same secret must be
// available in the restored environment, otherwise blocks and deletions cannot be matched.
export function publisherRecoveryKey(email: string) {
  return createHmac('sha256', recoverySecret()).update(email.trim().toLowerCase()).digest('hex');
}

export async function appendJournalLine(line: RecoveryJournalLine) {
  parseJournal(`${JSON.stringify(line)}\n`);
  const path = recoveryJournalPath();
  await mkdir(dirname(path), { recursive: true });
  // In production a missing journal is a closed gate, not a new empty log.
  const flags = process.env.NODE_ENV === 'production'
    ? constants.O_WRONLY | constants.O_APPEND
    : 'a';
  const handle = await open(path, flags, 0o600);
  try {
    await handle.appendFile(`${JSON.stringify(line)}\n`, 'utf8');
    // The action was committed before the worker copied this record.
    await handle.sync();
  } finally {
    await handle.close();
  }
}

export async function readJournal(path = recoveryJournalPath()) {
  return parseJournal(await readFile(path, 'utf8'));
}

export function parseJournal(text: string) {
  if (text && !text.endsWith('\n')) throw new Error('Incomplete recovery journal');
  const entries: RecoveryJournalLine[] = [];
  for (const [index, line] of text.split('\n').entries()) {
    if (!line.trim()) continue;
    try {
      const entry: unknown = JSON.parse(line);
      if (!validJournalLine(entry)) throw new Error('Invalid entry');
      entries.push(entry);
    } catch {
      throw new Error(`Invalid recovery journal line ${index + 1}`);
    }
  }
  return entries;
}

function validJournalLine(value: unknown): value is RecoveryJournalLine {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const entry = value as Record<string, unknown>;
  if (entry.origin !== undefined && entry.origin !== 'database') return false;
  const keysForAction: Record<string, string[]> = {
    'event.cancel': ['eventId'],
    'event.visibility': ['eventId', 'visible'],
    'publisher.block': ['publisher', 'blockId', 'events', 'endsAt'],
    'publisher.unblock': ['publisher', 'blockId'],
    'publisher.delete': ['publisher', 'publisherId'],
  };
  if (typeof entry.action !== 'string' || !keysForAction[entry.action]) return false;
  const allowed = new Set(['id', 'origin', 'action', 'at', ...keysForAction[entry.action]]);
  if (Object.keys(entry).some(key => !allowed.has(key))) return false;
  const uuid = (v: unknown) => typeof v === 'string' &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
  const date = (v: unknown) => typeof v === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v) &&
    Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
  const key = (v: unknown) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
  if (!uuid(entry.id) || !date(entry.at)) return false;
  switch (entry.action) {
    case 'event.cancel':
      return uuid(entry.eventId);
    case 'event.visibility':
      return uuid(entry.eventId) && typeof entry.visible === 'boolean';
    case 'publisher.block':
      return key(entry.publisher) && uuid(entry.blockId) &&
        Array.isArray(entry.events) && entry.events.every(uuid) &&
        (entry.endsAt === null || date(entry.endsAt));
    case 'publisher.unblock':
      return key(entry.publisher) && uuid(entry.blockId);
    case 'publisher.delete':
      return key(entry.publisher) && uuid(entry.publisherId);
    default:
      return false;
  }
}

export async function recoveryJournalReady() {
  if (process.env.NODE_ENV === 'production' && !process.env.RECOVERY_JOURNAL_PATH) return false;
  const path = recoveryJournalPath();
  try {
    await access(path, constants.R_OK | constants.W_OK);
    if (!(await stat(path)).isFile()) return false;
    await readJournal(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return false;
  }
  if (process.env.NODE_ENV === 'production') return false;
  try {
    await access(dirname(path), constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export async function assertPublicAccess() {
  if (!(await recoveryJournalReady())) {
    throw new Error('Recovery journal is unavailable; public access is closed');
  }
}
