// @vitest-environment jsdom
/**
 * Runs under jsdom, not the repo-wide happy-dom, for the same reason
 * chart.test.ts does: happy-dom drops comment nodes inside <svg>, which
 * destroys Lit's binding markers, and several components render SVG. axe over
 * a mis-parsed tree would report on markup the browser never sees.
 */
import { describe, it, expect } from 'vitest';
import axe from 'axe-core';
import { getCatalog, SURFACE_STATES } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './load-real-components.js';
import { mountEntry, DISABLED_AXE_RULES } from './a11y-harness.js';
import { entryVariants } from './variants.js';

// Loaded at module scope, not in beforeAll: the sweep below declares one test
// per catalog entry, and Vitest collects tests while evaluating the module, so
// the catalog has to be populated before `describe` runs.
await loadRealCatalog();

// axe-core holds one global run lock and throws "Axe is already running" when
// a second run starts before the first settles. A test that times out mid-run
// used to leave that lock held, so the next test failed for a reason that had
// nothing to do with its subject. Every run in this file queues behind the
// previous one instead.
let lastRun: Promise<unknown> = Promise.resolve();
function violationsFor(element: HTMLElement): Promise<string[]> {
  const run = lastRun.then(
    async () => {
      const results = await axe.run(element, {
        rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
      });
      return results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} node(s))`);
    },
  );
  lastRun = run.catch(() => undefined);
  return run;
}

// The sweep is one test PER ENTRY, not one test for the catalog. The catalog
// grew past 120 entries and the single 180 s test began timing out whenever
// the self-hosted runner was shared with a visual matrix -- a false red that
// named no component, then poisoned the follow-up probe through axe's run
// lock. Per-entry tests keep the same coverage (every entry x every state x
// every variant) while a red names the entry, and one slow entry cannot
// spend another entry's budget.
const PER_ENTRY_TIMEOUT_MS = 60_000;
let sweptChecked = 0;
let sweptDropped = 0;

describe('a11y gate', () => {
  it('has components to check — a vacuous sweep passes forever', () => {
    expect(getCatalog().length).toBeGreaterThanOrEqual(5);
    expect(SURFACE_STATES.length).toBe(6);
  });

  for (const entry of getCatalog()) {
    it(`${entry.name} is axe-clean in every designed state and prop variant`, async () => {
      const failures: string[] = [];
      const emptyRoots: string[] = [];
      let checked = 0;
      const { variants, dropped, uncovered } = entryVariants(entry, { exclude: ['state'] });
      sweptDropped += dropped;
      // `uncovered` is the escape hatch from propVariants that reports any
      // enum value that could not fit under VARIANT_CAP. Nobody reads it
      // unless something asserts on it, so a future component with a
      // >VARIANT_CAP-member enum would silently regress to partial coverage
      // with the signal unread. Fail loudly instead.
      expect(uncovered, `uncovered enum values: ${uncovered.join(', ')}`).toEqual([]);
      const expectedChecked = SURFACE_STATES.length * variants.length;
      for (const state of SURFACE_STATES) {
        for (const props of variants) {
          const surface = await mountEntry(entry, state, props);
          // A shadow root holding only its own `<style>` (childElementCount
          // <= 1) is exactly what every mount looked like before mountEntry
          // awaited `updateComplete` -- Lit's first render is a microtask, and
          // reading `shadowRoot` before it settles found nothing, so axe
          // reported zero violations for the wrong reason. `checked` alone
          // would not have caught that regression: it counts iterations, not
          // whether anything was actually there to check. This asserts the
          // second half of non-vacuity -- not just "N surfaces were mounted"
          // but "N surfaces actually rendered something".
          if (surface.root.childElementCount <= 1) {
            emptyRoots.push(`${entry.name} [${state}]`);
          }
          // Cleaned up before the next mount, not deferred to afterEach: this
          // sweep asks "is THIS entry in THIS state axe-clean", one surface at
          // a time. Leaving every prior mount sitting in `document.body` while
          // checking the next would let page-scoped rules -- e.g.
          // landmark-no-duplicate-banner, which counts <header> elements across
          // the whole document, piercing shadow roots -- fire because two
          // *different* states of the *same* component are simultaneously on
          // the page, which is never a real consumer's layout. That is a sweep
          // artifact, not a per-component defect.
          for (const violation of await violationsFor(surface.element)) {
            failures.push(`${entry.name} [${state}] ${JSON.stringify(props)} ${violation}`);
          }
          surface.cleanup();
          checked += 1;
        }
      }
      // Non-vacuity: if mountEntry or propVariants silently produced fewer
      // mounts than expected, `checked` would still increment on whatever it
      // did get but `failures` would be empty for the wrong reason -- so
      // assert the sweep's size explicitly rather than trusting the loop ran.
      expect(checked).toBe(expectedChecked);
      expect(checked).toBeGreaterThanOrEqual(SURFACE_STATES.length);
      sweptChecked += checked;
      expect(emptyRoots, `empty shadow roots:\n${emptyRoots.join('\n')}`).toEqual([]);
      expect(failures, `axe violations:\n${failures.join('\n')}`).toEqual([]);
    }, PER_ENTRY_TIMEOUT_MS);
  }

  it('swept more than components x states, and kept the dropped count visible', () => {
    // Runs after the per-entry tests in file order. The whole-catalog
    // non-vacuity check the single sweep used to make, kept as its own
    // assertion so a collection bug that declared zero entry tests would
    // still fail here rather than pass vacuously.
    expect(sweptChecked).toBeGreaterThan(getCatalog().length * SURFACE_STATES.length);
    // The dropped count must stay visible, not silently absorbed -- a future
    // component with many enums could otherwise halve its own coverage
    // without anything in this suite noticing.
    console.log(`propVariants dropped ${sweptDropped} combination(s) across the catalog (bounded by VARIANT_CAP)`);
  });

  it('disables only the rules jsdom cannot evaluate, and names why', () => {
    // Guards the guard: if someone silences a rule to make a component pass,
    // this list grows and the diff shows it.
    expect(DISABLED_AXE_RULES).toEqual(['color-contrast', 'target-size']);
  });

  it('actually reports a violation when one exists', async () => {
    // Proves axe is wired up and reaching the DOM at all. Without this, an
    // axe.run that silently returned zero violations for every input would
    // look identical to a clean pass.
    const probe = document.createElement('div');
    probe.innerHTML = '<img src="x.png">';
    document.body.append(probe);
    const violations = await violationsFor(probe);
    probe.remove();
    expect(violations.join(' ')).toContain('image-alt');
  });
});
