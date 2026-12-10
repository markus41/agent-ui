import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * A separate config so regenerating the accessibility report is a deliberate,
 * explicitly-invoked act — the same isolation `vitest.snapshot.config.ts`
 * gives the catalog snapshot, and for the same reason: an artifact that
 * rewrote itself on every gate run could never be stale, and therefore could
 * never catch the drift its staleness guard exists to catch.
 *
 * `environment: 'jsdom'`, not the repo-wide happy-dom, because this runs the
 * identical sweep `tools/guards/a11y.test.ts` runs and that file pins jsdom
 * for a measured reason: happy-dom drops comment nodes inside `<svg>`, which
 * destroys Lit's binding markers, and axe over a mis-parsed tree reports on
 * markup no browser ever sees.
 */
export default defineConfig({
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
    environment: 'jsdom',
    include: ['tools/a11y-report.gen.ts'],
    testTimeout: 900_000,
    hookTimeout: 60_000,
  },
});
