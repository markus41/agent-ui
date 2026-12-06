import { describe, expect, it } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { harnessDirectoryName } from './harness.js';

describe('visual harness worker isolation', () => {
  it('keeps a replacement worker page outside the exiting worker cleanup target', () => {
    const first = harnessDirectoryName('visual', {
      TEST_PARALLEL_INDEX: '7',
      TEST_WORKER_INDEX: '12',
    }, 101);
    const replacement = harnessDirectoryName('visual', {
      TEST_PARALLEL_INDEX: '7',
      TEST_WORKER_INDEX: '13',
    }, 101);
    expect(replacement).not.toBe(first);

    const root = mkdtempSync(join(tmpdir(), 'agent-ui-harness-'));
    try {
      const firstDirectory = join(root, first);
      const replacementDirectory = join(root, replacement);
      mkdirSync(firstDirectory);
      mkdirSync(replacementDirectory);
      const replacementPage = join(replacementDirectory, 'page.html');
      writeFileSync(replacementPage, 'replacement worker output', 'utf8');

      rmSync(firstDirectory, { recursive: true, force: true });

      expect(existsSync(replacementPage)).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('keeps immediate Playwright invocations in separate cleanup targets', () => {
    const firstRun = harnessDirectoryName('forced-colors', { TEST_WORKER_INDEX: '2' }, 201);
    const secondRun = harnessDirectoryName('forced-colors', { TEST_WORKER_INDEX: '2' }, 202);

    expect(secondRun).not.toBe(firstRun);
  });
});
