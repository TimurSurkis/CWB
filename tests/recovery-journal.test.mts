import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { appendJournalLine, parseJournal } from '../lib/recovery-journal.mts';
import { publishRecoveryJournal } from '../lib/recovery-publish.mts';
import { prepareRecoveryReplay } from '../lib/recovery-merge.mts';
import { buildRecoveryIndex, verifyRecoveryJournalIndex } from '../lib/recovery-remote.mts';
import type { RecoveryJournalLine } from '../lib/recovery-journal.mts';

const id = randomUUID();
const eventId = randomUUID();
const at = '2026-12-15T12:00:00.000Z';
const line = (value: unknown) => `${JSON.stringify(value)}\n`;

test('accepts a complete known entry and an empty journal', () => {
  const entry = { id, action: 'event.cancel', eventId, at };
  assert.deepEqual(parseJournal(line(entry)), [entry]);
  assert.deepEqual(parseJournal(''), []);
});

test('rejects truncated, unknown and malformed entries', () => {
  assert.throws(() => parseJournal(JSON.stringify({ id, action: 'event.cancel', eventId, at })));
  assert.throws(() => parseJournal(line({ id, action: 'unknown', at })));
  assert.throws(() => parseJournal(line({ id, action: 'event.visibility', eventId, at, visible: 'false' })));
  assert.throws(() => parseJournal(line({ id, action: 'publisher.block', at, publisher: 'bad', blockId: id, events: [], endsAt: null })));
  assert.throws(() => parseJournal(line({ id, action: 'event.cancel', eventId, at: '2026-02-30T12:00:00.000Z' })));
  assert.throws(() => parseJournal(line({ id, action: 'event.cancel', eventId, at, email: 'private@example.test' })));
});

test('publishes the complete journal without overwriting an existing file', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'cwb-recovery-publish-'));
  try {
    const target = join(directory, 'journal.jsonl');
    const contents = Buffer.from(line({ id, action: 'event.cancel', eventId, at }));
    await publishRecoveryJournal(target, contents);
    assert.deepEqual(await readFile(target), contents);
    await assert.rejects(publishRecoveryJournal(target, Buffer.from('replacement')));
    assert.deepEqual(await readFile(target), contents);
    assert.deepEqual(await readdir(directory), ['journal.jsonl']);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('production append does not create a missing journal', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'cwb-recovery-missing-'));
  const env: Record<string, string | undefined> = process.env;
  const previousNodeEnv = env.NODE_ENV;
  const previousPath = process.env.RECOVERY_JOURNAL_PATH;
  try {
    env.NODE_ENV = 'production';
    process.env.RECOVERY_JOURNAL_PATH = join(directory, 'missing.jsonl');
    await assert.rejects(appendJournalLine({ id, origin: 'database', action: 'event.cancel', eventId, at }), { code: 'ENOENT' });
    assert.deepEqual(await readdir(directory), []);
  } finally {
    if (previousNodeEnv === undefined) delete env.NODE_ENV;
    else env.NODE_ENV = previousNodeEnv;
    if (previousPath === undefined) delete process.env.RECOVERY_JOURNAL_PATH;
    else process.env.RECOVERY_JOURNAL_PATH = previousPath;
    await rm(directory, { recursive: true, force: true });
  }
});

test('recovery replays only actions newer than the database backup', () => {
  const saved: RecoveryJournalLine = { id, origin: 'database', action: 'event.cancel', eventId, at };
  const later: RecoveryJournalLine = {
    id: randomUUID(), origin: 'database', action: 'event.visibility', eventId, visible: false, at,
  };
  assert.deepEqual(prepareRecoveryReplay([saved, later], [saved]), {
    journal: [saved, later], replay: [later],
  });
  assert.deepEqual(prepareRecoveryReplay([], [saved]), { journal: [saved], replay: [] });
  assert.throws(() => prepareRecoveryReplay([{ id, action: 'event.cancel', eventId, at }], []));
  assert.throws(() => prepareRecoveryReplay([later], [saved]));
});

test('journal index detects an older or altered journal', () => {
  const first: RecoveryJournalLine = { id, origin: 'database', action: 'event.cancel', eventId, at };
  const second: RecoveryJournalLine = {
    id: randomUUID(), origin: 'database', action: 'event.visibility', eventId, visible: false, at,
  };
  const journal = Buffer.from(line(first) + line(second));
  const index = buildRecoveryIndex(journal).toString('utf8');
  assert.deepEqual(verifyRecoveryJournalIndex(journal, index), [first, second]);
  const extra = Buffer.concat([journal, Buffer.from(line({
    id: randomUUID(), origin: 'database', action: 'event.cancel', eventId: randomUUID(), at,
  }))]);
  assert.equal(verifyRecoveryJournalIndex(extra, index).length, 3);
  assert.throws(() => verifyRecoveryJournalIndex(Buffer.from(line(first)), index), /older/);
  assert.throws(() => verifyRecoveryJournalIndex(Buffer.from(journal.toString().replace(eventId, randomUUID())), index));
  assert.throws(() => verifyRecoveryJournalIndex(Buffer.from(''), index));
  assert.equal(verifyRecoveryJournalIndex(Buffer.from(''), buildRecoveryIndex(Buffer.from('')).toString('utf8')).length, 0);
});
