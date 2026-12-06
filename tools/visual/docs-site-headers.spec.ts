import { test, expect } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Live proof for the dojo-lane requirement on the `vercel.json` frame
 * carve-out (2026-09-03): that `Cross-Origin-Opener-Policy: same-origin`
 * sitting alongside `X-Frame-Options: SAMEORIGIN` and
 * `Content-Security-Policy: frame-ancestors 'self'` does not itself block a
 * same-origin iframe, verified in a real browser rather than by asserting
 * the header string merely changed. COOP governs `window.opener` isolation
 * between browsing contexts, not frame-embedding permission -- this is the
 * empirical check of that claim, not just a comment repeating it.
 *
 * `tools/dojo/**` does not exist yet (see
 * `docs/superpowers/plans/2026-09-02-agent-workbench-lanes.md` L5), so this
 * never requests real dojo content or asserts a 200 there. It stands up its
 * own local HTTP server and copies the header VALUES straight out of the
 * repo's `vercel.json`, onto synthetic fixture pages -- the response headers
 * this repository actually controls are what is under test.
 *
 * Deliberately a separate config/suite from `playwright.widgets.config.ts`:
 * that one loads a built widget from `file://` under the widget's OWN CSP
 * (baked in by `buildMcpAppCsp`); this one serves fixtures over real HTTP so
 * the docs-site's response headers are exercised, not a widget document.
 *
 * Run with `pnpm smoke:docs-headers`.
 */

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

type Header = { readonly key: string; readonly value: string };
type HeaderRule = { readonly source: string; readonly headers: readonly Header[] };

function loadRule(source: string): HeaderRule {
  const config = JSON.parse(readFileSync(join(REPO_ROOT, 'docs-site/headers.json'), 'utf8')) as { headers: HeaderRule[] };
  const rule = config.headers.find((r) => r.source === source);
  if (!rule) throw new Error(`docs-site/headers.json has no header rule for source ${JSON.stringify(source)}`);
  return rule;
}

function fixture(marker: string): string {
  return `<!doctype html><html><body>${marker}</body></html>`;
}

let server: Server;
let baseUrl: string;

test.beforeAll(async () => {
  // Re-read the three rules from the header policy itself, rather than copying
  // their header values here, so a future edit to those values (without
  // touching this spec) is still exercised for real. Only the rule NAMES
  // (the `source` strings) are hard-coded.
  const general = loadRule('/((?!catalog/dojo/).*)');
  const control = loadRule('/catalog/dojo/((?!frames/).*)');
  const frame = loadRule('/catalog/dojo/frames/(.*)');

  const routes = new Map<string, { readonly rule: HeaderRule; readonly body: string }>([
    [
      '/harness.html',
      {
        rule: { source: '', headers: [] },
        body: `<!doctype html><html><body>
          <iframe id="denyFrame" src="/general-fixture.html"></iframe>
          <iframe id="controlFrame" src="/catalog/dojo/index-fixture.html"></iframe>
          <iframe id="childFrame" src="/catalog/dojo/frames/child-fixture.html"></iframe>
        </body></html>`,
      },
    ],
    ['/general-fixture.html', { rule: general, body: fixture('deny-loaded') }],
    ['/catalog/dojo/index-fixture.html', { rule: control, body: fixture('control-loaded') }],
    ['/catalog/dojo/frames/child-fixture.html', { rule: frame, body: fixture('child-loaded') }],
  ]);

  server = createServer((req, res) => {
    const route = routes.get(req.url ?? '');
    if (!route) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8',
      ...Object.fromEntries(route.rule.headers.map((h) => [h.key, h.value])),
    });
    res.end(route.body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
});

test('the dojo control-page and widget-frame header sets let a real same-origin iframe load; the general DENY set still refuses one', async ({ page }) => {
  await page.goto(`${baseUrl}/harness.html`);

  await expect(page.frameLocator('#controlFrame').locator('body')).toHaveText('control-loaded', { timeout: 5000 });
  await expect(page.frameLocator('#childFrame').locator('body')).toHaveText('child-loaded', { timeout: 5000 });

  // Negative control, proving this harness discriminates rather than always
  // succeeding: the general rule's X-Frame-Options: DENY must still refuse
  // to render inside a frame, even same-origin.
  let deniedFrameLoaded = true;
  try {
    await expect(page.frameLocator('#denyFrame').locator('body')).toHaveText('deny-loaded', { timeout: 2000 });
  } catch {
    deniedFrameLoaded = false;
  }
  expect(deniedFrameLoaded, 'X-Frame-Options: DENY must still block a same-origin frame').toBe(false);
});
