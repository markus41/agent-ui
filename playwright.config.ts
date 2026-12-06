import { defineConfig } from '@playwright/test';

/**
 * Pins every environment value that could make the same matrix cell render
 * different pixels between two runs -- Task 2's whole job is proving that
 * cell renders byte-identically twice, so anything left to the machine here
 * would be a flake source disguised as a passing gate.
 *
 * - browserName: 'chromium' only, both here and as the sole `projects` entry
 *   below. Firefox and WebKit rasterize text, box-shadows and SVG differently
 *   from Chromium and from each other -- a second browser would be a second
 *   visual gate wearing this one's clothes, not more coverage of the same one.
 * - viewport + deviceScaleFactor: 1: an unpinned viewport takes whatever size
 *   Playwright's default window happens to be; an unpinned scale factor takes
 *   the OS's display scaling (this dev machine runs at 125%), and both change
 *   every pixel in the screenshot, not just the ones near an edge.
 * - reducedMotion: 'reduce': stops a screenshot from landing mid-transition,
 *   which is the ordinary meaning of "reduce motion for a screenshot tool".
 *   But it has a second, non-obvious consequence worth stating plainly: the
 *   components' `@media (prefers-reduced-motion: reduce)` branch (see
 *   data-grid.css, stat-tile.css, tool-call-card.css, root.css) is the ONLY
 *   branch this gate ever visually verifies. The full-motion branch ships
 *   unverified by this suite. That is a real coverage boundary, not a
 *   convenience default, and it is written down here so it stays visible
 *   rather than becoming an implicit assumption nobody chose on purpose.
 * - timezoneId + locale: fixed so any date/number formatting reachable from
 *   sample props renders the same string on any machine, not just this one.
 */
export default defineConfig({
  testDir: './tools/visual',
  // Playwright's default testMatch also picks up `*.test.ts` -- which is
  // Vitest's own suffix, and `tools/visual/page.test.ts` (Task 1's file)
  // already uses it, in the same directory. Without this, Playwright tries
  // to run that Vitest file too, and it fails opaquely (Vitest's `expect`
  // reaches for worker state Playwright's process never set up) rather than
  // being skipped. Restricting to `*.spec.ts` -- this file's own suffix --
  // is what keeps the two runners out of each other's way.
  testMatch: '**/*.spec.ts',
  // The built-widget smoke lives in this directory but is not part of this
  // gate: it loads `artifacts/widgets/*.html`, which only exists after
  // `pnpm build:widgets`, and it records no baseline. It has its own config
  // (playwright.widgets.config.ts) and its own script, `pnpm smoke:widgets`.
  testIgnore: '**/widget-smoke.spec.ts',
  // true: one spec file's tests fan out across every worker process. The
  // original `false` here papered over a real race -- each worker re-runs a
  // spec's top-level `startHarness`, and a scratch directory keyed by spec
  // name alone made workers of the same file overwrite and dispose each
  // other's harness page. That race is now designed out where it lived:
  // harness.ts keys the directory by spec name AND worker process
  // (TEST_WORKER_INDEX), so each worker builds and uses its own copy until
  // that process exits. Serial-by-file had become the suite's long pole: the
  // sweep was
  // sized when the catalog held 10 components and now holds 76, so three
  // files meant at most three workers grinding ~2,700 browser tests each.
  // Per-cell determinism is untouched -- every test still navigates its own
  // page and the double-render check would report any contention-induced
  // variance as flake, loudly, before the baseline comparison ran.
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter:
    process.env.GITHUB_ACTIONS === 'true'
      ? [
          ['github'],
          ['json', { outputFile: 'test-results/visual-results.json' }],
          ['junit', { outputFile: 'test-results/visual-results.xml' }],
        ]
      : 'list',
  /**
   * Baselines live in one flat, human-readable directory:
   * `tools/visual/__screenshots__/<Entry>--<theme>--<brand>--<mode>--<state>.png`.
   *
   * Two things are deliberately ABSENT from this template that Playwright's
   * default puts in:
   *
   * - `{platform}`. Not because baselines are portable across operating
   *   systems -- they are emphatically not, a screenshot being a picture of
   *   one OS's font rasterizer -- but because this repo answers that by having
   *   exactly ONE recording environment instead of one baseline set per
   *   machine (`tools/visual/in-linux.mts`, and the same container image in
   *   `.github/workflows/gate.yml`). With `{platform}` in the path, running
   *   the suite natively on a Windows dev box would not fail: it would find no
   *   win32 baseline and quietly RECORD one, producing a second set that
   *   nobody inspected and that CI never checks. Leaving it out means that run
   *   fails loudly against the Linux baseline instead, which is the correct
   *   answer to "you are verifying in the wrong environment".
   * - `{projectName}`. There is one project, `chromium`, and pinning a single
   *   browser is a stated decision above rather than a default that might grow
   *   a second entry later.
   */
  snapshotPathTemplate: 'tools/visual/__screenshots__/{arg}{ext}',
  expect: {
    toHaveScreenshot: {
      // No tolerance, in either dimension. `threshold` defaults to 0.2 (a
      // per-pixel colour distance a difference must exceed before it counts at
      // all) and it is set to 0 here for the same reason the determinism check
      // compares buffers with `.equals()` rather than a fuzzy match: a
      // tolerance is exactly how a real one-pixel regression gets absorbed
      // silently by the gate that exists to trip on it. This is only
      // affordable because determinism was established first -- every cell was
      // proven to render byte-identically twice before any baseline was
      // recorded, so there is no antialiasing jitter for a tolerance to
      // absorb, and any difference at all is a real change.
      maxDiffPixels: 0,
      threshold: 0,
    },
  },
  use: {
    browserName: 'chromium',
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    timezoneId: 'UTC',
    locale: 'en-US',
  },
  projects: [{ name: 'chromium' }],
});
