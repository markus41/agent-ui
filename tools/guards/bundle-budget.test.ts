import { describe, it, expect, beforeAll } from 'vitest';
import { readdirSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  measureComponents,
  BUDGET_BYTES,
  BLOCK_BUDGET_BYTES,
  BLOCKS,
  SIBLING_PACKAGES,
  budgetFor,
} from './measure-bundle.js';
import { REPO_ROOT } from './source-scan.js';

const componentsDir = join(REPO_ROOT, 'packages/core/src/components');

function componentDirs(): string[] {
  if (!existsSync(componentsDir)) return [];
  return readdirSync(componentsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .filter((d) => existsSync(join(componentsDir, d.name, `${d.name}.ts`)))
    .map((d) => d.name);
}

function entryFor(dir: string): string {
  return join(componentsDir, dir, `${dir}.ts`);
}

function componentEntries(): string[] {
  return componentDirs().map(entryFor);
}

describe('bundle budget guard', () => {
  // Every entry bundled exactly once, up front, and read by every assertion
  // below instead of each re-bundling its own subset. Three of these tests
  // used to call esbuild again for entries the first one had already
  // measured (BLOCKS members, and componentEntries()[0] a second time) --
  // real esbuild-process cost paid three times over on every `pnpm test`,
  // not a style difference. `beforeAll` runs once for the whole describe
  // block, same as an inline `await measureComponents(...)` at module scope
  // would, but keeps the async work inside vitest's own lifecycle.
  let sizes: ReadonlyMap<string, number>;

  // Bundling ~80+ real entries through esbuild in one beforeAll is CPU-bound
  // work, not a hang risk -- the only failure mode a hook timeout catches
  // here is "the machine was busy," which flaked this exact hook under
  // fleet-wide contention (multiple concurrent `pnpm gate` runs) on
  // 2026-09-04. The prior 15s local override was TIGHTER than this file's
  // own global hookTimeout (20s in vitest.config.ts), so it added risk with
  // no corresponding benefit: the global default was already the real
  // safety net against a genuine hang. Widened rather than removed outright,
  // so an actual infinite hang still fails eventually; the size budget
  // itself (BUDGET_BYTES/BLOCK_BUDGET_BYTES, asserted below) is what
  // enforces the thing this guard is actually for, and it is not
  // time-based, so widening this has no effect on what the guard catches.
  beforeAll(async () => {
    sizes = await measureComponents(componentEntries());
  }, 60_000);

  function sizeOf(dir: string): number {
    const size = sizes.get(entryFor(dir));
    if (size === undefined) throw new Error(`${dir} was not in the measured entry set`);
    return size;
  }

  it('states the budget in bytes', () => {
    expect(BUDGET_BYTES).toBe(12 * 1024);
  });

  it('states the block budget, and keeps it distinct from the primitive one', () => {
    expect(BLOCK_BUDGET_BYTES).toBe(20 * 1024);
    // The point of a CLASS is that the primitive ceiling is unchanged. If
    // these ever converge, the allowance has quietly become a global raise.
    expect(BLOCK_BUDGET_BYTES).toBeGreaterThan(BUDGET_BYTES);
  });

  it('every component bundles under the budget for its class', () => {
    const over: string[] = [];
    for (const dir of componentDirs()) {
      const budget = budgetFor(dir);
      const size = sizeOf(dir);
      if (size > budget) {
        const cls = BLOCKS.includes(dir) ? 'block' : 'primitive';
        over.push(`${dir}: ${size} bytes exceeds the ${cls} budget of ${budget}`);
      }
    }
    expect(over, over.join('\n')).toEqual([]);
  });

  it('every name on BLOCKS is really a block -- it must compose other entries', () => {
    // The claim the list makes. A primitive parked here to silence the guard
    // imports nothing from the package, and is caught by exactly that.
    const notComposing = BLOCKS.filter((dir) => {
      if (!existsSync(entryFor(dir))) return true;
      return !readFileSync(entryFor(dir), 'utf8').includes('@ahling_dev/agent-ui-core/components/');
    });
    expect(
      notComposing,
      'on BLOCKS but composes no other catalog entry -- it is a primitive, and the ' +
        'primitive budget applies to it',
    ).toEqual([]);
  });

  it('every name on BLOCKS still needs the allowance -- one that fits gives it back', () => {
    // The half that stops the list rotting, same shape as ALLOWED_DIVERGENCE
    // in fallback-agreement. An entry that has shrunk under the primitive
    // budget is a silenced assertion that will never speak again.
    const stale: string[] = [];
    for (const dir of BLOCKS) {
      if (!existsSync(entryFor(dir))) {
        stale.push(`${dir} is on BLOCKS but no longer exists -- delete its entry`);
        continue;
      }
      const size = sizeOf(dir);
      if (size <= BUDGET_BYTES) {
        stale.push(`${dir} now fits the primitive budget (${size} <= ${BUDGET_BYTES}) -- delete its entry from BLOCKS`);
      }
    }
    expect(stale, stale.join('\n')).toEqual([]);
  });

  it('every externalized sibling package is really external in the shipped bundle', () => {
    // The claim SIBLING_PACKAGES makes: this specifier is a peer module the
    // consumer loads once, so charging it to a component double-counts. The
    // proof is the built artifact — a bare `from"<package>"` in a shipped
    // per-component bundle is the package NOT being inlined. A name that no
    // bundle imports, or that the build starts inlining, is a silent discount
    // and fails here.
    const dist = join(REPO_ROOT, 'packages/core/dist/components');
    expect(
      existsSync(dist),
      'run `pnpm build:packages` first: this asserts against the shipped bundles',
    ).toBe(true);
    const bundles = componentDirs()
      .map((dir) => join(dist, dir, `${dir}.js`))
      .filter((path) => existsSync(path))
      .map((path) => readFileSync(path, 'utf8'));
    expect(bundles.length).toBeGreaterThan(0);
    // Quote-agnostic: the shipped bundles are readable ESM, the measured one
    // is minified, and a check pinned to one quote character would pass or
    // fail on a bundler setting rather than on the import being external.
    const importsIt = (code: string, pkg: string): boolean =>
      new RegExp(`from\\s*['"]${pkg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]`).test(code);
    const unproven = SIBLING_PACKAGES.filter(
      (pkg) => !bundles.some((code) => importsIt(code, pkg)),
    );
    expect(
      unproven,
      'externalized from the measurement but not imported by any shipped component bundle',
    ).toEqual([]);
  });

  it('measures a real bundle rather than reporting zero', () => {
    const entries = componentEntries();
    if (entries.length === 0) return; // vacuous until Plan 2
    expect(sizes.get(entries[0]!)).toBeGreaterThan(0);
  });
});
