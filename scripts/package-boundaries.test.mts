import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { BOUNDARY_MATRIX, checkPackageBoundaries } from './package-boundaries.mts';
import { PACKAGES, REPO_ROOT } from './package-config.mts';

const NAMES = {
  tokens: '@ahling_dev/agent-ui-tokens',
  'mcp-apps': '@ahling_dev/agent-ui-mcp-apps',
  core: '@ahling_dev/agent-ui-core',
  'ag-ui': '@ahling_dev/agent-ui-ag-ui',
  a2ui: '@ahling_dev/agent-ui-a2ui',
} as const;

function pair(v: { fromPackage: string; toPackage: string }): string {
  return `${v.fromPackage} -> ${v.toPackage}`;
}

async function makeTree(files: Record<string, string>): Promise<string> {
  const root = join(tmpdir(), `aui-boundaries-${process.pid}-${Math.random().toString(36).slice(2)}`);
  for (const [rel, content] of Object.entries(files)) {
    await mkdir(join(root, dirname(rel)), { recursive: true });
    await writeFile(join(root, rel), content, 'utf8');
  }
  return root;
}

await test('the matrix encodes the one-way direction: leaves, core, adapters', () => {
  assert.deepEqual(BOUNDARY_MATRIX[NAMES.tokens], []);
  assert.deepEqual(BOUNDARY_MATRIX[NAMES['mcp-apps']], []);
  assert.deepEqual(BOUNDARY_MATRIX[NAMES['ag-ui']], []);
  assert.deepEqual(BOUNDARY_MATRIX[NAMES.core], [NAMES.tokens, NAMES['mcp-apps']]);
  assert.deepEqual(BOUNDARY_MATRIX[NAMES.a2ui], [NAMES.core]);
});

await test('the real tree respects the one-way package import direction', async () => {
  const result = await checkPackageBoundaries(REPO_ROOT, PACKAGES);
  assert.deepEqual(result.violations, []);
  // Guard against a vacuously-passing scanner: the real edges
  // (core -> tokens, core -> mcp-apps, a2ui -> core) must be visible.
  assert.ok(result.crossPackageImports >= 19, `expected the existing edges, saw ${result.crossPackageImports}`);
});

await test('reverse and skipping imports are reported, by package name and by relative path', async () => {
  const root = await makeTree({
    'packages/tokens/src/index.ts':
      `import { forbidden } from '${NAMES.core}';\nexport const a = 1;\n`,
    'packages/mcp-apps/src/index.ts':
      `import { forbidden } from '${NAMES.core}';\nexport const b = 2;\n`,
    'packages/core/src/index.ts':
      `import { forbidden } from '${NAMES.a2ui}';\nexport const c = 3;\n`,
    'packages/core/src/relative-bypass.ts':
      `import { forbidden } from '../../a2ui/src/index.js';\nexport const d = 4;\n`,
    'packages/a2ui/src/index.ts':
      `import { skipped } from '${NAMES.tokens}';\nimport { sibling } from '${NAMES['ag-ui']}';\nexport const e = 5;\n`,
    'packages/core/src/allowed-relative.ts':
      `import { ok } from '../../mcp-apps/src/index.js';\nexport const f = 6;\n`,
  });
  try {
    const result = await checkPackageBoundaries(root, PACKAGES);
    assert.deepEqual(
      result.violations.map(pair).sort(),
      [
        `${NAMES.a2ui} -> ${NAMES.tokens}`,
        `${NAMES.a2ui} -> ${NAMES['ag-ui']}`,
        `${NAMES.core} -> ${NAMES.a2ui}`,
        `${NAMES.core} -> ${NAMES.a2ui}`,
        `${NAMES.tokens} -> ${NAMES.core}`,
        `${NAMES['mcp-apps']} -> ${NAMES.core}`,
      ].sort(),
    );
    // The relative import into an allowed package stays clean.
    const relativeTargets = result.violations.filter((v) => v.specifier.startsWith('../')).map(pair);
    assert.deepEqual(relativeTargets, [`${NAMES.core} -> ${NAMES.a2ui}`]);
    // Violations carry a location a contributor can open.
    for (const v of result.violations) {
      assert.ok(v.file.startsWith('packages/'), v.file);
      assert.ok(v.line >= 1, String(v.line));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

await test('the existing edges pass, including relative paths and shared tooling escapes', async () => {
  const root = await makeTree({
    'packages/core/src/index.ts':
      `import { t } from '${NAMES.tokens}';\nimport { m } from '${NAMES['mcp-apps']}';\nexport const ok = t + m;\n`,
    'packages/core/src/relative.ts':
      `import { m } from '../../mcp-apps/src/index.js';\nexport const ok2 = m;\n`,
    'packages/a2ui/src/index.ts':
      `import { c } from '${NAMES.core}';\nexport const ok3 = c;\n`,
    // Integration tests reach into the shared repo tools/ workspace; that is
    // outside every package directory and stays allowed.
    'packages/a2ui/src/catalog.integration.test.ts':
      `import { loadRealCatalog } from '../../../tools/guards/load-real-components.js';\nexport const ok4 = loadRealCatalog;\n`,
    'packages/tokens/src/index.ts': `export const leaf = 1;\n`,
    'packages/mcp-apps/src/index.ts': `export const leaf2 = 2;\n`,
    'packages/ag-ui/src/index.ts': `export const leaf3 = 3;\n`,
  });
  try {
    const result = await checkPackageBoundaries(root, PACKAGES);
    assert.deepEqual(result.violations, []);
    // tokens, mcp-apps (named) + mcp-apps (relative) + core, from the
    // five cross-package imports in the tree; the tools/ escape is not one.
    assert.equal(result.crossPackageImports, 4);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
