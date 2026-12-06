/**
 * The visual-regression gate. See
 * docs/contributing/visual-regression.md.
 *
 * Every cell is checked TWICE OVER, and the order matters:
 *
 * 1. **Determinism**, in memory. The cell is rendered twice in the same run
 *    and the two screenshots compared with `.equals()` -- byte-identical, no
 *    tolerance. This originally ran alone, before recording baselines. A
 *    visual gate whose baselines were committed before determinism was
 *    established becomes a re-record ritual: it fails, someone re-records, and
 *    it never fails again. Every cell passed it on Linux and on Windows before
 *    a single baseline was written, which is why `EXCLUDED_CELLS` below is
 *    empty.
 * 2. **The baseline**, on disk, under `__screenshots__/`. Compared with zero
 *    tolerance in both dimensions (`maxDiffPixels: 0, threshold: 0` in
 *    playwright.config.ts) -- affordable precisely because step 1 proved there
 *    is no jitter for a tolerance to absorb.
 *
 * Step 1 is not made redundant by step 2. A baseline comparison alone cannot
 * distinguish "this cell regressed" from "this cell never renders the same
 * thing twice", and those need opposite responses. Keeping the determinism
 * check in front means a newly-flaky cell reports itself as flaky instead of
 * arriving as a mystery baseline diff that someone re-records away.
 *
 * Baselines are Linux, recorded through `tools/visual/in-linux.mts` and
 * verified by CI in the same pinned container image -- a screenshot is a
 * picture of one OS's font rasterizer, so there is one recording environment
 * and every verifier is it. See that file's header for the full reasoning.
 *
 * Manifest-driven, like the rest of the guard suite: `ENTRY_NAMES` is not a
 * hand-written list but the catalog the built page actually registered, read
 * back out of the browser by `startHarness` (see `harness.ts` for why it has
 * to be asked of a browser rather than imported here). A component added
 * later is screenshotted the moment it registers -- nothing to edit in this
 * file.
 */
import { test, expect } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { MATRIX } from './page.js';
import { startHarness } from './harness.js';

/**
 * Cells excluded from the sweep, by name, with a written reason -- exactly
 * how `DISABLED_AXE_RULES` in `tools/guards/a11y-harness.ts` excludes two axe
 * rules. A cell landing here means it was investigated and found genuinely
 * unable to render byte-identically twice. A silently-skipped cell would be a
 * lie; this list is how a known limit stays visible in a diff instead. Empty:
 * every cell proved deterministic, on Linux and on Windows, before any
 * baseline was recorded.
 */
const EXCLUDED_CELLS: ReadonlySet<string> = new Set([]);

// Top-level await: this is an ESM spec file (root package.json's
// "type": "module"), and Playwright's own TypeScript transform runs it as
// one, so the module body can await before the `test()` calls below register
// -- required, since Playwright collects every `test()` call synchronously as
// the file loads, before any fixture (including the per-test `page`) is
// available.
const harness = await startHarness('visual');
const PAGE_URL = harness.pageUrl;
const ENTRY_NAMES = harness.entryNames;

/**
 * The floor. Never lower this to make a run pass — a shrinking catalog is the
 * regression, not the assertion. Raise it when the library genuinely grows.
 */
const MINIMUM_ENTRIES = 10;

const CELLS_PER_ENTRY =
  MATRIX.themes.length * MATRIX.brands.length * MATRIX.modes.length * MATRIX.states.length;

const EXPECTED_CELL_COUNT =
  ENTRY_NAMES.length * MATRIX.themes.length * MATRIX.brands.length * MATRIX.modes.length * MATRIX.states.length;

/**
 * Asserted before the per-cell tests below, and independently of how many of
 * them actually got registered: with ten components today this must be
 * 10 x 3 x 3 x 2 x 2 = 360. If either number drifts from what the matrix claims,
 * the sweep below is not sweeping what this file says it sweeps -- the same
 * "no gate may pass vacuously" rule the whole guard suite lives by.
 * `ENTRY_NAMES.length` is checked on its own too: a discovery page that
 * silently found no registered components would make `EXPECTED_CELL_COUNT`
 * zero, and zero cells is a run that screenshots nothing -- it must fail
 * loudly, not pass for lack of anything to disagree with.
 */
test('sweeps the full matrix -- entries x themes x brands x modes x states', () => {
  // Derived from the registry, not hand-bumped. The literals here were
  // `toBe(10)` and `toBe(360)`, which meant every component added to the
  // library broke the visual gate until someone remembered to edit this file —
  // and the obvious "fix" is to raise the number, which is indistinguishable
  // from a component silently going unswept.
  //
  // A FLOOR still applies, because the real failure this pins is the discovery
  // page finding nothing: `ENTRY_NAMES.length` of zero makes EXPECTED_CELL_COUNT
  // zero, and a sweep of zero cells screenshots nothing while passing. The
  // floor can only ever be raised deliberately; it cannot drift downward with
  // a regression.
  expect(ENTRY_NAMES.length).toBeGreaterThanOrEqual(MINIMUM_ENTRIES);
  expect(EXPECTED_CELL_COUNT).toBe(ENTRY_NAMES.length * CELLS_PER_ENTRY);
  expect(CELLS_PER_ENTRY).toBe(36);
});

for (const entryName of ENTRY_NAMES) {
  for (const theme of MATRIX.themes) {
    for (const brand of MATRIX.brands) {
      for (const mode of MATRIX.modes) {
        for (const state of MATRIX.states) {
          const cellName = `${entryName} theme=${theme} brand=${brand} mode=${mode} state=${state}`;
          if (EXCLUDED_CELLS.has(cellName)) continue;

          // Flat, readable, and stable: the file this cell's baseline lands in
          // is derivable from the cell name alone, so a diff in a pull request
          // says which component in which theme changed without anyone having
          // to decode a hash.
          const baselineName = `${entryName}--${theme}--${brand}--${mode}--${state}.png`;

          test(`${cellName} matches its baseline`, async ({ page }, testInfo) => {
            const url = `${PAGE_URL}?${new URLSearchParams({ entry: entryName, theme, brand, mode, state })}`;

            await page.goto(url);
          // `reducedMotion: 'reduce'` in playwright.config.ts's `use` block
          // does NOT reach a `file://` navigation done through `page.goto` --
          // measured 2026-08-19: `matchMedia('(prefers-reduced-motion:
          // reduce)').matches` reads `false` here despite the config, so any
          // component with an `infinite` CSS animation (only Skeleton's
          // shimmer, today) keeps ticking `background-position` on every
          // navigation. `animations: 'disabled'` below only fast-forwards
          // FINITE animations/transitions to completion; Playwright cancels an
          // infinite one to "initial state" instead, and that reset is not
          // guaranteed to land two navigations apart in the same frame, which
          // is what made `Skeleton ... state=ready` fail its determinism check
          // on essentially random theme/brand cells. Forcing the media feature
          // explicitly, per navigation, is what actually engages each
          // component's own `@media (prefers-reduced-motion: reduce)` branch
          // (skeleton.css) and gives this suite the flat, non-animated render
          // the config already claimed to produce.
            await page.emulateMedia({ reducedMotion: 'reduce' });
          // Load-bearing: wait on the readiness attribute page.ts sets AFTER
          // both the mounted entry's and the shell's updateComplete resolve,
          // never on a timeout. Screenshotting on a timer is the commonest
          // source of visual flake -- the exact thing Task 2 existed to rule
          // out before anything got recorded.
            await page.waitForFunction(() => document.body.dataset.ready === 'true');
            // Chromium starts a fresh page with the pointer at (0, 0), which
            // accidentally hovers controls mounted against the top edge.
            // Park it in the empty viewport corner so reloads compare the
            // component's resting state rather than two transition frames.
            const viewport = page.viewportSize();
            if (viewport) await page.mouse.move(viewport.width - 1, viewport.height - 1);
            // `animations: 'disabled'` — the same setting `toHaveScreenshot`
            // applies BY DEFAULT two assertions below. Without it here, this
            // check captured un-settled frames and then demanded they be
            // byte-identical, while the baseline comparison it gates compared
            // settled ones: the two halves of this test disagreed about what a
            // stable render is.
            //
            // Measured 2026-08-18 with CI=1: 99 cells failed this way, every
            // one a component with entrance motion (Drawer, Skeleton, Toast,
            // Spinner, Popover, Dialog, Tooltip, Tabs...). None of the original
            // ten moved, because none of them animate on mount. The components
            // were never wrong; the pre-check was reading them mid-flight.
            const captureOptions = { animations: 'disabled' } as const;
            const first = await page.screenshot(captureOptions);

            await page.goto(url);
            // Same navigation-scoped reset as above -- required again here,
            // not just once before the loop, because it is the `page.goto`
            // itself that drops the emulated media feature.
            await page.emulateMedia({ reducedMotion: 'reduce' });
            await page.waitForFunction(() => document.body.dataset.ready === 'true');
            if (viewport) await page.mouse.move(viewport.width - 1, viewport.height - 1);
            const second = await page.screenshot(captureOptions);

          // Byte-identical, not "close" -- no pixel tolerance. A tolerance
          // here is exactly how a real one-pixel regression would later get
          // absorbed silently instead of failing the gate it exists to trip.
            if (!second.equals(first)) {
              writeFileSync(testInfo.outputPath('first-render.png'), first);
              writeFileSync(testInfo.outputPath('second-render.png'), second);
              await testInfo.attach('first-render', { body: first, contentType: 'image/png' });
              await testInfo.attach('second-render', { body: second, contentType: 'image/png' });
            }
            expect(second.equals(first)).toBe(true);

          // Only now, with this cell proven stable in THIS run, is it worth
          // asking whether it still matches what was recorded. Playwright
          // writes actual/expected/diff PNGs under test-results/ on failure,
          // so a red gate hands over the picture rather than just a byte
          // count.
            await expect(page).toHaveScreenshot(baselineName);
          });
        }
      }
    }
  }
}

test('SurfaceShell ready visibly distinguishes every brand strength', async ({ page }) => {
  for (const theme of MATRIX.themes) {
    const renders = new Map<string, Buffer>();
    for (const brand of MATRIX.brands) {
      await page.goto(
        `${PAGE_URL}?${new URLSearchParams({
          entry: 'SurfaceShell', theme, brand, mode: 'inline', state: 'ready',
        })}`,
      );
      // Same per-navigation reset as the matrix sweep above -- kept here too
      // so this test does not become the next latent flake the moment shell
      // chrome grows a CSS animation of its own.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForFunction(() => document.body.dataset.ready === 'true');
      renders.set(brand, await page.screenshot());
    }

    // A shell without slotted content used to render as an empty page, making
    // its three mode snapshots byte-identical even after brand chrome existed.
    // The generic harness child in page.ts keeps this proof about product
    // pixels rather than accidentally testing a blank canvas.
    expect(
      new Set([...renders.values()].map((image) => image.toString('base64'))).size,
      `SurfaceShell ready is visually identical across brand strengths in ${theme}`,
    ).toBe(MATRIX.brands.length);
  }
});
