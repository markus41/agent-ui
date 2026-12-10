import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * A separate config so regenerating the catalog snapshot is a deliberate,
 * explicitly-invoked act.
 *
 * It must NOT be reachable from the default `vitest run`. A generator that
 * ran as part of the normal suite would rewrite the baseline on every gate
 * run, and a baseline that updates itself can never detect the removal or
 * rename it exists to catch — the guard would be green forever while
 * measuring nothing.
 *
 * `environment: 'happy-dom'` is duplicated from the root config rather than
 * built on it with `mergeConfig`. Vite's `mergeConfig` concatenates array
 * fields, so merging would union this file's `include` with the root's —
 * dragging the entire test suite into every `pnpm snapshot:catalog` run and
 * defeating the isolation this file exists to provide.
 */
export default defineConfig({
  // Snapshot discovery dynamically imports components. Keep bare component imports
  // on the same source identity so nested imports cannot register both source and
  // packaged custom elements in one CustomElementRegistry.
  resolve: {
    alias: [
      {
        find: /^@ahling_dev\/agent-ui-core\/components\/([^/]+)$/,
        replacement: fileURLToPath(
          new URL('./packages/core/src/components/$1/$1.ts', import.meta.url),
        ),
      },
    ],
  },
  test: {
    environment: 'happy-dom',
    include: ['tools/snapshot-catalog.gen.ts'],
    testTimeout: 15_000,
  },
});
