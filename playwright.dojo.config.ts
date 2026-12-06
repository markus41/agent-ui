import { defineConfig } from '@playwright/test';

/**
 * The dojo smoke gate, deliberately separate from `playwright.config.ts` and
 * from `playwright.widgets.config.ts`.
 *
 * It is a third kind of test with a third kind of input. The visual suite
 * renders components from source and compares screenshots against committed
 * baselines. The widget smoke loads one finished `artifacts/widgets/*.html` from
 * `file://` under the real MCP Apps CSP and asks only whether it runs. This one
 * drives the FINISHED dojo build over HTTP and asks whether the three protocol
 * paths actually work end to end: a run replays through the real store, a
 * malformed payload is refused by the real parser, and a widget is framed by the
 * real host element.
 *
 * ### Why a server, and why at this path
 *
 * `file://` is not an option here, unlike the widget smoke. The MCP Apps tab
 * `fetch`es its widget document, and a `file://` document is an opaque origin
 * that cannot fetch anything. `tools/dojo/serve.mts` therefore serves `dist/` at
 * `/catalog/dojo/` — the same route `scripts/vercel-build.mjs` mounts it at — so
 * the smoke exercises the deployed shape rather than a convenient one.
 *
 * Run it with `pnpm smoke:dojo`, which builds the site first.
 */
export default defineConfig({
  testDir: './tools/dojo',
  testMatch: '**/*.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.GITHUB_ACTIONS === 'true' ? 'github' : 'list',
  webServer: {
    command: 'node tools/dojo/serve.mts',
    url: 'http://127.0.0.1:4178/catalog/dojo/',
    reuseExistingServer: !process.env.CI,
    stdout: 'pipe',
    stderr: 'pipe',
  },
  use: {
    baseURL: 'http://127.0.0.1:4178',
    browserName: 'chromium',
    /**
     * Same escape hatch as `playwright.widgets.config.ts`: an image that ships
     * its own Chromium instead of Playwright's pinned download. The path stays
     * in the environment because a machine-absolute path is never a committed
     * value here.
     */
    launchOptions: process.env.AUI_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.AUI_CHROMIUM_EXECUTABLE }
      : {},
    viewport: { width: 1400, height: 900 },
    deviceScaleFactor: 1,
    timezoneId: 'UTC',
    locale: 'en-US',
  },
  projects: [{ name: 'chromium' }],
});
