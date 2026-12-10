import { describe, it, expect } from 'vitest';
import { readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT, readText } from './source-scan.js';

/**
 * `scripts/package-config.mts` is plain JS with no declaration file, and this
 * suite runs with `noImplicitAny`. It is also build configuration -- importing
 * it would execute it. Read the literal list as written instead: the thing
 * being asserted IS the hand-maintained source text, not a runtime value.
 */
function declaredComponents(): string[] {
  const src = readText('scripts/package-config.mts');
  const block = /export const COMPONENTS = \[([\s\S]*?)\];/.exec(src);
  if (!block?.[1]) throw new Error('COMPONENTS array not found in scripts/package-config.mts');
  return [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1] as string).sort();
}


/**
 * The reachability guard.
 *
 * A component's existence is asserted in THREE independent places, and only
 * one of them is automatic:
 *
 *   1. the directory walk in `load-real-components.ts` — automatic, and what
 *      every other guard in this suite sees;
 *   2. `COMPONENTS` in `scripts/package-config.mts` — hand-written; decides
 *      what esbuild actually BUILDS;
 *   3. the `exports` map in `packages/core/package.json` — hand-written;
 *      decides what a consumer can IMPORT.
 *
 * Nothing reconciled them, and the two failure shapes that produces are both
 * silent and both end the same way — the consumer concludes the component does
 * not work and hand-rolls their own, which is the non-adoption this library
 * keeps paying for.
 *
 *   Missing from (3): every guard passes, the component ships inside the
 *   tarball, and `@ahling_dev/agent-ui-core/components/<name>` resolves to
 *   nothing.
 *
 *   Missing from (2): worse. `tsc` still emits `<name>.d.ts`, so the import
 *   type-checks and the editor offers full IntelliSense for a component that
 *   has no `.js` at runtime. Types say yes, the module loader says no.
 *
 * Measured 2026-08-18: eleven components (list-row, split-shell, resize-handle,
 * honest-state, filter-bar, page-header, tag, prompt-composer, nav-item,
 * user-card, unread-dot) were registered, gated and green in all 1,613 unit
 * tests while being both unbuildable and unimportable. The only thing that
 * noticed was esbuild failing to resolve a bare specifier — surfaced as five
 * failures in `tools/visual/page.test.ts`, a file that has nothing to do with
 * packaging.
 *
 * The lists stay explicit on purpose: deriving the published surface from a
 * directory walk would auto-publish a half-written component. Explicit is
 * fine. Silently divergent is not — so this asserts equality in both
 * directions, the same shape `theme-contrast` uses for its allowlist.
 */

const COMPONENTS_REL = 'packages/core/src/components';
const COMPONENTS_DIR = join(REPO_ROOT, COMPONENTS_REL);

type ExportEntry = { types?: string; import?: string };
type ExportMap = Record<string, ExportEntry | string>;

/**
 * A component directory as `load-real-components.ts` defines one: a directory
 * holding `<dir>/<dir>.ts`. A directory without that file registers nothing,
 * so it is not a component and must not be required to build or export.
 */
function componentDirectories(): string[] {
  if (!existsSync(COMPONENTS_DIR)) return [];
  return readdirSync(COMPONENTS_DIR)
    .filter((entry) => statSync(join(COMPONENTS_DIR, entry)).isDirectory())
    .filter((entry) => existsSync(join(COMPONENTS_DIR, entry, `${entry}.ts`)))
    .sort();
}

/**
 * Exactly `./components/<name>`. Deeper subpaths — e.g.
 * `./components/surface-shell/embedded/widget-entry` — are additional entry
 * points into an existing component, not components in their own right, and
 * must not be read as phantoms.
 */
const TOP_LEVEL = /^\.\/components\/([^/]+)$/;

export function topLevelExports(exports: ExportMap): string[] {
  const names: string[] = [];
  for (const key of Object.keys(exports)) {
    const match = TOP_LEVEL.exec(key);
    if (match?.[1]) names.push(match[1]);
  }
  return names.sort();
}

/** Pure set reconciliation, so it can be mutation-proved against fixtures. */
export function reconcile(actual: string[], declared: string[]) {
  const declaredSet = new Set(declared);
  const actualSet = new Set(actual);
  return {
    missing: actual.filter((name) => !declaredSet.has(name)).sort(),
    extra: declared.filter((name) => !actualSet.has(name)).sort(),
  };
}

/** The path convention every existing entry follows, stated as a rule so a
 *  typo in a hand-written path fails here and not at a consumer's import. */
export function expectedPaths(name: string) {
  return {
    types: `./dist/components/${name}/${name}.d.ts`,
    import: `./dist/components/${name}/${name}.js`,
  };
}

const pkg = JSON.parse(readText('packages/core/package.json')) as { exports: ExportMap };
const dirs = componentDirectories();

describe('every component is discoverable, buildable and importable', () => {
  it('finds components to check at all', () => {
    // Non-vacuity, and a floor rather than a bare non-zero check: an emptied
    // components directory, or the `<dir>/<dir>.ts` filter above narrowing to
    // match only some of today's directories, would otherwise let every
    // assertion below pass having checked a subset nobody chose. The floor
    // sits two below today's real count (82) so ordinary churn (a component
    // added or removed) still passes while a regression that discovers only
    // a fraction of them does not. Same margin gate.test.ts uses for the
    // workflow-file discovery guard over the same shape.
    expect(dirs.length, `component directories found: ${dirs.join(', ')}`).toBeGreaterThan(80);
  });

  it('builds every component the guards can see', () => {
    const { missing, extra } = reconcile(dirs, declaredComponents());
    expect(
      missing,
      'registered and gated, but NOT in COMPONENTS in scripts/package-config.mts, ' +
        'so esbuild never emits a .js for them. tsc still emits .d.ts, so an ' +
        'import type-checks and then fails at runtime.',
    ).toEqual([]);
    expect(
      extra,
      'listed in COMPONENTS but no <dir>/<dir>.ts exists; the build will fail ' +
        'or emit an empty module.',
    ).toEqual([]);
  });

  it('exports every component the guards can see', () => {
    const { missing, extra } = reconcile(dirs, topLevelExports(pkg.exports));
    expect(
      missing,
      'no export subpath, so no consumer can import them. Add to ' +
        'packages/core/package.json "exports":\n' +
        missing
          .map((n) => `  "./components/${n}": ${JSON.stringify(expectedPaths(n))}`)
          .join('\n'),
    ).toEqual([]);
    expect(
      extra,
      'export subpaths pointing at directories that do not exist (or hold no ' +
        '<dir>/<dir>.ts); importing these resolves to a missing file.',
    ).toEqual([]);
  });

  it('points every subpath at the conventional artifact', () => {
    const wrong: string[] = [];
    for (const [key, value] of Object.entries(pkg.exports)) {
      const name = TOP_LEVEL.exec(key)?.[1];
      if (!name || !dirs.includes(name)) continue;
      const entry = value as ExportEntry;
      const want = expectedPaths(name);
      if (entry.types !== want.types) {
        wrong.push(`${key} types: ${String(entry.types)} != ${want.types}`);
      }
      if (entry.import !== want.import) {
        wrong.push(`${key} import: ${String(entry.import)} != ${want.import}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('has actually built the artifact each subpath names', () => {
    // `pnpm test` runs `build:packages` first, so a missing artifact here means
    // the component failed to build — not that the build was skipped. Asserted
    // rather than skipped-when-absent: a guard that stands down when its
    // evidence is missing reports a green that carries no information.
    const missing: string[] = [];
    for (const [key, value] of Object.entries(pkg.exports)) {
      const name = TOP_LEVEL.exec(key)?.[1];
      if (!name || !dirs.includes(name)) continue;
      const entry = value as ExportEntry;
      for (const rel of [entry.types, entry.import]) {
        if (!rel) continue;
        if (!existsSync(join(REPO_ROOT, 'packages/core', rel))) missing.push(`${key} -> ${rel}`);
      }
    }
    expect(
      missing,
      'declared but not on disk. Run `node ./scripts/build-packages.mts`; if it ' +
        'is already built, this component failed to compile.',
    ).toEqual([]);
  });
});

describe('the reconciler itself', () => {
  // Mutation proof driven by fixtures. Nothing on disk is touched: an agent
  // left a real mutation behind in a repo file earlier today, so guards here
  // prove themselves against data, never by editing the tree.
  const exportsFixture: ExportMap = {
    '.': './dist/index.js',
    './components/badge': expectedPaths('badge'),
    './components/card': expectedPaths('card'),
    './components/card/embedded/widget': { import: './dist/x.js' },
  };

  it('passes when the lists agree', () => {
    expect(reconcile(['badge', 'card'], ['badge', 'card'])).toEqual({ missing: [], extra: [] });
  });

  it('catches a component absent from a declared list', () => {
    expect(reconcile(['badge', 'card', 'tag'], ['badge', 'card']).missing).toEqual(['tag']);
  });

  it('catches a declared name with no component behind it', () => {
    expect(reconcile(['badge'], ['badge', 'card']).extra).toEqual(['card']);
  });

  it('reads only single-segment subpaths as components', () => {
    // './components/card/embedded/widget' must not register as a component, or
    // every multi-entry component fails this guard forever.
    expect(topLevelExports(exportsFixture)).toEqual(['badge', 'card']);
  });
});

/**
 * The composite rule.
 *
 * Each component is bundled on its own with `@ahling_dev/agent-ui-core/*` marked
 * external. A RELATIVE import of a sibling component therefore gets INLINED
 * into the importer's bundle, so `@customElement('aui-x')` runs once in
 * `x.js` and again inside the importer -- and the second call throws
 * "Failed to execute 'define' on 'CustomElementRegistry': the name has already
 * been used with this registry" the moment both modules load.
 *
 * Measured 2026-08-18, on the first two components that ever composed another:
 * `split-shell` -> `resize-handle` and `user-card` -> `avatar`. Both wrote the
 * natural relative path. Both broke the build for every component, not just
 * their own.
 *
 * Sibling-component imports must use the package's own bare specifier, which
 * stays external and resolves to the single shared module. Imports that do not
 * leave the component's own directory, and imports of shared non-component
 * modules one level up (`../../surface-element.js`, `../../states.js`), are
 * unaffected -- neither defines a custom element.
 */
describe('a component composes a sibling by bare specifier, never a relative path', () => {
  const offenders: string[] = [];
  for (const dir of dirs) {
    const entry = join(COMPONENTS_DIR, dir, `${dir}.ts`);
    if (!existsSync(entry)) continue;
    const src = readText(`${COMPONENTS_REL}/${dir}/${dir}.ts`);
    // '../<sibling>/...' -- exactly one level up, then into another directory.
    // '../../' is the package root (surface-element, states) and is fine.
    for (const match of src.matchAll(/from\s+'(\.\.\/(?!\.\.\/)[^/']+\/[^']+)'|import\s+'(\.\.\/(?!\.\.\/)[^/']+\/[^']+)'/g)) {
      const spec = match[1] ?? match[2];
      if (spec) offenders.push(`${dir}/${dir}.ts imports '${spec}'`);
    }
  }

  it('has no relative sibling-component import', () => {
    expect(
      offenders,
      'a relative path inlines the sibling and double-defines its custom ' +
        'element; use the package bare specifier instead, e.g. ' +
        "import '@ahling_dev/agent-ui-core/components/avatar';",
    ).toEqual([]);
  });
});
