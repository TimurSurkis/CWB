import { readFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { recoveryJournalPath } from '../lib/recovery-journal.mts';
import { uploadRecoverySnapshot } from '../lib/recovery-remote.mts';

const destinations: unknown = JSON.parse(process.env.RECOVERY_REMOTES || '[]');
if (!Array.isArray(destinations) || !destinations.length ||
    !destinations.every(value => typeof value === 'string' && value.length > 0)) {
  throw new Error('RECOVERY_REMOTES must be a non-empty JSON array of rclone destinations');
}
const interval = Number(process.env.RECOVERY_SYNC_SECONDS || 60);
if (!Number.isInteger(interval) || interval < 10) throw new Error('RECOVERY_SYNC_SECONDS must be at least 10');
const watch = process.argv.includes('--watch');
const controller = new AbortController();
process.once('SIGINT', () => controller.abort());
process.once('SIGTERM', () => controller.abort());

async function sync() {
  const contents = await readFile(recoveryJournalPath());
  const results = await Promise.allSettled(
    (destinations as string[]).map(destination => uploadRecoverySnapshot(contents, destination)),
  );
  for (const [index, result] of results.entries()) {
    if (result.status === 'fulfilled') {
      console.log(JSON.stringify({ event: 'recovery.copy', destination: index + 1, ...result.value }));
    } else {
      console.error(JSON.stringify({ event: 'recovery.copy_failed', destination: index + 1 }));
    }
  }
  return results.every(result => result.status === 'fulfilled');
}

do {
  try {
    if (!await sync() && !watch) process.exitCode = 1;
  } catch {
    console.error(JSON.stringify({ event: 'recovery.copy_failed', reason: 'journal unavailable or invalid' }));
    if (!watch) process.exitCode = 1;
  }
  if (!watch || controller.signal.aborted) break;
  try {
    await wait(interval * 1000, undefined, { signal: controller.signal });
  } catch (error) {
    if (!(error instanceof Error) || error.name !== 'AbortError') throw error;
  }
} while (!controller.signal.aborted);
