/**
 * The container image CI verifies baselines in must be the one they were
 * recorded in.
 *
 * `tools/visual/in-linux.mts` derives its container tag from the installed
 * `@playwright/test` version. CI must invoke that harness rather than declaring
 * a separate job container that can drift from the recording environment.
 *
 * The failure it prevents is quiet and expensive. Bump `@playwright/test` and
 * the recorder immediately moves to the new image, with a new Chromium and
 * possibly a new font package; CI stays on the old tag. Baselines re-recorded
 * locally would then differ from what CI renders on text antialiasing alone,
 * and the gate would go red on every cell of every PR, for a reason nobody
 * would look for in a dependency bump. The obvious response to a gate that
 * fails on everything is to re-record it until it stops -- which is exactly
 * the re-record ritual this whole gate was built to avoid.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../..');

describe('visual gate CI image', () => {
  it('pins the same Playwright container tag the baselines were recorded in', () => {
    const installed = JSON.parse(
      readFileSync(join(repoRoot, 'node_modules/@playwright/test/package.json'), 'utf8'),
    ).version as string;

    const harness = readFileSync(join(repoRoot, 'tools/visual/in-linux.mts'), 'utf8');

    expect(harness).toContain(
      'const image = `mcr.microsoft.com/playwright:v${playwrightVersion}-noble`;',
    );
    expect(installed).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
