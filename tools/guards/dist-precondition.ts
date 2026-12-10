import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './source-scan.js';

/**
 * Vitest `globalSetup`, wired from `vitest.config.ts`. Runs once, in the main
 * process, strictly before any test file is even collected.
 *
 * That timing is the reason this exists rather than an in-file check. A
 * dist-backed guard fails one of two ways when `packages/core/dist` has never
 * been built: some assert at runtime and can check for themselves
 * (`bundle-budget.test.ts:119` already does, with the message this file
 * reuses); others — `scaffolding-containment.test.ts`, `widget-csp.test.ts`,
 * and every guard that imports a component by its bare `@ahling_dev/agent-ui-core`
 * specifier rather than the `/components/<name>` subpath this repo's own
 * `vitest.config.ts` aliases to source — fail at COLLECTION, because the
 * import itself resolves through the package's `exports` map straight to a
 * `dist/*` file that is not there yet. A `beforeAll` inside the file never
 * runs in that case; the file dies before Vitest can call anything in it. A
 * check that only some guards can reach is not a fix for the guards that
 * cannot reach it, which is why this lives in `globalSetup` instead — the one
 * place that runs before collection for every file in the same invocation,
 * dist-backed or not.
 *
 * `bare vitest run` reproduces this on a fresh worktree because the build
 * dependency `pnpm test` and `pnpm gate` both satisfy is implicit, arriving as
 * a side effect of `verify:api-contract` rather than being named by either
 * script. `pnpm vitest run <file>` — the natural command for iterating on one
 * suite, and the one this repo's own docs hand a contributor — does not run
 * that side effect, so the guards are the first thing to notice, and used to
 * do so with four different confusing shapes instead of one.
 */
export default function distPrecondition(): void {
  const marker = join(REPO_ROOT, 'packages/core/dist/catalog.json');
  if (!existsSync(marker)) {
    throw new Error(
      'run `pnpm build:packages` first: the guard suite asserts against ' +
        'packages/core/dist, which does not exist yet.',
    );
  }
}
