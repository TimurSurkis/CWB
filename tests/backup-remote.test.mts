import assert from 'node:assert/strict';
import { test } from 'node:test';
import { oldRemoteBackups, validateBackupRemote } from '../lib/backup-remote.mts';

const stamp = (day: number) => `2026-12-${String(day).padStart(2, '0')}T03-17-00-000Z`;

test('validates remote backup destinations', () => {
  assert.equal(validateBackupRemote('b2:bucket/cwb/'), 'b2:bucket/cwb');
  assert.equal(validateBackupRemote('/srv/cwb-backups'), '/srv/cwb-backups');
  assert.throws(() => validateBackupRemote('/'));
  assert.throws(() => validateBackupRemote('-fatal'));
  assert.throws(() => validateBackupRemote('b2:bucket\nnext'));
});

test('keeps the latest remote copies and always keeps the uploaded one', () => {
  assert.deepEqual(oldRemoteBackups([stamp(1), stamp(2), stamp(3), stamp(4)], 2, stamp(4)), [stamp(1), stamp(2)]);
  assert.deepEqual(oldRemoteBackups([stamp(1), stamp(2), stamp(3), stamp(4)], 2, stamp(1)), [stamp(2)]);
  assert.deepEqual(oldRemoteBackups(['not-a-backup', stamp(1)], 1, stamp(1)), []);
  assert.deepEqual(oldRemoteBackups([stamp(2), stamp(1), stamp(2)], 1, stamp(2)), [stamp(1)]);
});
