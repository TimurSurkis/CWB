import { spawn } from 'node:child_process';

const limits = ['--contimeout', '10s', '--timeout', '5m',
  '--retries', '3', '--low-level-retries', '3'];
const stampPattern = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z$/;

export function validateBackupRemote(value: string) {
  const trimmed = value.replace(/\/+$/, '');
  if (!trimmed || value.startsWith('-') || /[\r\n\0]/.test(value)) {
    throw new Error('Invalid BACKUP_REMOTE destination');
  }
  return trimmed;
}

export function oldRemoteBackups(names: string[], keep: number, current: string) {
  const valid = [...new Set(names.filter(name => stampPattern.test(name)))].sort();
  const keepSet = new Set(valid.slice(-keep));
  keepSet.add(current);
  return valid.filter(name => !keepSet.has(name));
}

function runRclone(command: string, args: string[]) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(command, [...args, ...limits], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => { if (stdout.length < 65536) stdout += chunk; });
    child.stderr.on('data', chunk => { if (stderr.length < 4000) stderr += chunk; });
    child.once('error', reject);
    child.once('close', code => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`rclone failed (${code})${stderr.trim() ? `: ${stderr.trim()}` : ''}`));
    });
  });
}

export async function syncBackupRemote(input: {
  sourceDir: string;
  stamp: string;
  remoteRoot: string;
  keep: number;
}) {
  const command = process.env.RCLONE || 'rclone';
  const daily = `${input.remoteRoot}/daily`;
  const temporary = `${daily}/.tmp-${input.stamp}`;
  const target = `${daily}/${input.stamp}`;
  try {
    await runRclone(command, ['copy', '--checksum', input.sourceDir, temporary]);
    await runRclone(command, ['check', '--checksum', '--one-way', input.sourceDir, temporary]);
    await runRclone(command, ['move', '--delete-empty-src-dirs', temporary, target]);
    await runRclone(command, ['check', '--checksum', '--one-way', input.sourceDir, target]);
  } catch (error) {
    await runRclone(command, ['purge', temporary]).catch(() => {});
    throw error;
  }
  const listing = await runRclone(command, ['lsf', '--dirs-only', daily]);
  const names = listing.split('\n').map(line => line.trim().replace(/\/+$/, '')).filter(Boolean);
  const removed: string[] = [];
  for (const name of oldRemoteBackups(names, input.keep, input.stamp)) {
    await runRclone(command, ['purge', `${daily}/${name}`]);
    removed.push(name);
  }
  return { target, removed };
}
