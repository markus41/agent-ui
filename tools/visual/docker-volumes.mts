import { createHash } from 'node:crypto';

export const PNPM_STORE_VOLUME = 'agent-ui-kit-visual-pnpm-store';

function safeNamePart(value: unknown, fallback: string) {
  const safe = String(value ?? '').toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '');
  return safe || fallback;
}

/**
 * CI volumes are isolated per workflow run/job/shard. Local invocations add
 * the process id to a checkout hash so two simultaneous verifiers never share
 * a mutable node_modules tree on the same Docker daemon.
 */
export function moduleVolumeNamespace({ repoRoot, env = process.env, pid = process.pid }: { repoRoot: string; env?: NodeJS.ProcessEnv; pid?: number }) {
  const runId = safeNamePart(env.GITHUB_RUN_ID, '');
  if (runId) {
    const attempt = safeNamePart(env.GITHUB_RUN_ATTEMPT, '1');
    const job = safeNamePart(env.GITHUB_JOB, 'visual');
    const shard = safeNamePart(env.VISUAL_SHARD, 'whole');
    return `run-${runId}-${attempt}-${job}-${shard}`;
  }

  const checkout = createHash('sha256').update(repoRoot).digest('hex').slice(0, 16);
  return `checkout-${checkout}-process-${safeNamePart(pid, 'unknown')}`;
}

export function moduleVolumeNames(namespace: string, workspaceDirs: readonly string[]) {
  return workspaceDirs.map((dir) => {
    const workspace = dir === '' ? 'root' : dir.replace(/[/\\]/g, '-');
    return `agent-ui-kit-visual-${namespace}-nm-${workspace}`;
  });
}

/** Remove only this invocation's mutable module volumes; never the shared store. */
export function removeModuleVolumes<T>(spawn: (command: string, args: string[], options: { stdio: 'inherit' }) => T, volumeNames: readonly string[]) {
  return spawn('docker', ['volume', 'rm', ...volumeNames], { stdio: 'inherit' });
}
