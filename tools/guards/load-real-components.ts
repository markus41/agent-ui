import { readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { REPO_ROOT } from './source-scan.js';

const COMPONENTS_DIR = join(REPO_ROOT, 'packages/core/src/components');

/**
 * NOT a fixture: this walks the real `components/` directory on disk and
 * dynamically imports the real `<dir>/<dir>.ts` module for each real
 * subdirectory it finds, purely for its `registerComponent(...)` module-scope
 * side effect. No synthetic data is registered here -- `getCatalog()`
 * reflects exactly whatever is actually on disk under `components/`, nothing
 * more and nothing hand-listed. This is what keeps spec §10's guarantee
 * intact: "a component added years from now is covered the moment it is
 * registered, and there is no per-component opt-in to forget" -- a directory
 * that didn't exist when this file was written is still discovered and
 * imported the next time it runs, with zero edits here.
 *
 * This is deliberately NOT how production code sees the catalog.
 * `packages/core/src/index.ts` does not re-export `components/*` — doing so
 * would make every consumer of `@ahling_dev/agent-ui-core` pull in every
 * registered component as an unremovable side effect (this package has no
 * `"sideEffects": false`), busting the 12KB-per-component bundle budget
 * (`tools/guards/bundle-budget.test.ts`) for anyone who imports so much as a
 * type. This file has zero production bundle impact: nothing that ships in a
 * production bundle imports it. Its only consumers are dev-only tooling —
 * the guard suite (`tools/guards/*.test.ts`, run under Vitest) and the
 * catalog snapshot generator (`tools/snapshot-catalog.gen.ts`, run under its
 * own `vitest.snapshot.config.ts`) — neither reachable from
 * `packages/core/src/index.ts`.
 *
 * Walking the directory (rather than maintaining a list anywhere) is also
 * what keeps this from becoming a per-component opt-in point — there's
 * nothing to add when a new component ships, guard-side or production-side.
 */
export async function loadRealCatalog(): Promise<void> {
  if (!existsSync(COMPONENTS_DIR)) return;
  const directories = readdirSync(COMPONENTS_DIR).filter((entry) =>
    statSync(join(COMPONENTS_DIR, entry)).isDirectory(),
  );
  for (const dir of directories) {
    const entryPath = join(COMPONENTS_DIR, dir, `${dir}.ts`);
    if (existsSync(entryPath)) {
      await import(pathToFileURL(entryPath).href);
    }
  }
}
