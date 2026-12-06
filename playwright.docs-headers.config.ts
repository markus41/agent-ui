import { defineConfig } from '@playwright/test';

/**
 * Proves, in a real browser, that the exact header combination `vercel.json`
 * sends the dojo's control page and its future widget-frame path -- COOP:
 * same-origin, X-Frame-Options: SAMEORIGIN, Content-Security-Policy:
 * frame-ancestors 'self' -- does not itself block a same-origin iframe from
 * loading, and that the general (DENY) rule still blocks one. Deliberately
 * separate from `playwright.widgets.config.ts`: that suite loads a built
 * widget from `file://` under the widget's OWN content-security policy; this
 * one serves synthetic fixtures over real HTTP so the response HEADERS this
 * repository controls are the thing under test, not the widget's document.
 *
 * Nothing exists under `catalog/dojo/frames/*` yet (`tools/dojo/**` is not
 * built -- see `docs/superpowers/plans/2026-09-02-agent-workbench-lanes.md`
 * L5), so this never asserts a 200 on real dojo content; it stands up its
 * own local server and copies the header VALUES out of `vercel.json` onto
 * synthetic fixture pages.
 *
 * Run with `pnpm smoke:docs-headers`.
 */
export default defineConfig({
  testDir: './tools/visual',
  testMatch: '**/docs-site-headers.spec.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.GITHUB_ACTIONS === 'true' ? 'github' : 'list',
  use: {
    browserName: 'chromium',
    launchOptions: process.env.AUI_CHROMIUM_EXECUTABLE
      ? { executablePath: process.env.AUI_CHROMIUM_EXECUTABLE }
      : {},
    viewport: { width: 1024, height: 768 },
  },
  projects: [{ name: 'chromium' }],
});
