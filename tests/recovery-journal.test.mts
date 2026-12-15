import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { parseJournal } from '../lib/recovery-journal.mts';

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
});
