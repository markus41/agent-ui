import { describe, expect, it, vi } from 'vitest';
import { moduleVolumeNames, moduleVolumeNamespace, PNPM_STORE_VOLUME, removeModuleVolumes } from './docker-volumes.mts';

const WORKSPACES = ['', 'packages/core', 'packages/tokens', 'tools'];

describe('visual Docker volume isolation', () => {
  it('gives concurrent workflow runs disjoint mutable module volumes', () => {
    const first = moduleVolumeNames(moduleVolumeNamespace({
      repoRoot: '/runner-a/work/repo',
      env: { GITHUB_RUN_ID: '100', GITHUB_RUN_ATTEMPT: '1', GITHUB_JOB: 'visual' },
      pid: 1,
    }), WORKSPACES);
    const second = moduleVolumeNames(moduleVolumeNamespace({
      repoRoot: '/runner-b/work/repo',
      env: { GITHUB_RUN_ID: '101', GITHUB_RUN_ATTEMPT: '1', GITHUB_JOB: 'visual' },
      pid: 1,
    }), WORKSPACES);

    expect(new Set(first).size).toBe(WORKSPACES.length);
    expect(first.every((name: string) => !second.includes(name))).toBe(true);
  });

  it('gives concurrent shards in one workflow run disjoint mutable module volumes', () => {
    const first = moduleVolumeNames(moduleVolumeNamespace({
      repoRoot: '/runner-a/work/repo',
      env: {
        GITHUB_RUN_ID: '100',
        GITHUB_RUN_ATTEMPT: '1',
        GITHUB_JOB: 'visual',
        VISUAL_SHARD: '1-of-2',
      },
      pid: 1,
    }), WORKSPACES);
    const second = moduleVolumeNames(moduleVolumeNamespace({
      repoRoot: '/runner-b/work/repo',
      env: {
        GITHUB_RUN_ID: '100',
        GITHUB_RUN_ATTEMPT: '1',
        GITHUB_JOB: 'visual',
        VISUAL_SHARD: '2-of-2',
      },
      pid: 1,
    }), WORKSPACES);

    expect(first.every((name: string) => !second.includes(name))).toBe(true);
  });

  it('isolates simultaneous local processes even in one checkout', () => {
    const first = moduleVolumeNamespace({ repoRoot: '/work/repo', env: {}, pid: 10 });
    const second = moduleVolumeNamespace({ repoRoot: '/work/repo', env: {}, pid: 11 });
    expect(first).not.toBe(second);
  });

  it('cleans exactly the mutable volumes while preserving the shared pnpm store', () => {
    const volumes = moduleVolumeNames('run-100-1-visual', WORKSPACES);
    const spawn = vi.fn(() => ({ status: 0 }));

    removeModuleVolumes(spawn, volumes);

    expect(spawn).toHaveBeenCalledWith('docker', ['volume', 'rm', ...volumes], { stdio: 'inherit' });
    expect(volumes).not.toContain(PNPM_STORE_VOLUME);
    expect(PNPM_STORE_VOLUME).toBe('agent-ui-kit-visual-pnpm-store');
  });
});
