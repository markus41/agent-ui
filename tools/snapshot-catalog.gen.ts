/**
 * Regenerates tools/guards/catalog-snapshot.json.
 *
 * Running this is a deliberate act. The snapshot is the only record of what
 * the catalog looked like before your change, so a regeneration shows up in
 * review as a diff — and a diff that REMOVES a line is a breaking change that
 * needs a new CATALOG_ID, not a snapshot refresh.
 *
 * This runs under Vitest (via vitest.snapshot.config.ts) rather than plain
 * tsx: every real component imports its stylesheet with Vite's `?inline`
 * query, which only Vite/Vitest know how to resolve — `loadRealCatalog()`
 * only functions inside a Vite-powered runtime. That config is deliberately
 * excluded from the default `vitest run` (see its own doc comment): a
 * generator that ran as part of `pnpm gate` would rewrite the baseline on
 * every gate run, and a baseline that updates itself can never detect the
 * removal or rename it exists to catch.
 */
import { writeFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import { getCatalog, CATALOG_ID } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './guards/load-real-components.js';
import { snapshotCatalog, SNAPSHOT_PATH } from './guards/catalog-snapshot.js';

describe('catalog snapshot generator', () => {
  // No expect() here — this is a file-write shaped like a test, not a check.
  // It exists only because loadRealCatalog() needs a Vite-powered runtime
  // (see the file header). "1 test passed" means the write succeeded, NOT
  // that the snapshot's contents are correct — that is what
  // catalog-compatibility.test.ts checks against the committed file.
  it('writes tools/guards/catalog-snapshot.json', async () => {
    await loadRealCatalog();
    const catalog = getCatalog();
    if (catalog.length === 0) {
      throw new Error(
        'Refusing to write an empty snapshot. loadRealCatalog() registered nothing — ' +
          'that is a bug in the loader, not an empty catalog.',
      );
    }
    writeFileSync(
      SNAPSHOT_PATH,
      `${JSON.stringify(snapshotCatalog(catalog, CATALOG_ID), null, 2)}\n`,
      'utf8',
    );
    console.log(`wrote ${SNAPSHOT_PATH}: ${catalog.length} entries`);
  });
});
