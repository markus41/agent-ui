import { test, expect, type Page } from '@playwright/test';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildMcpAppCsp } from '../../packages/mcp-apps/src/server.js';
import { withHostCsp } from '../../packages/mcp-apps/src/host.js';

/**
 * `aui-app-host` against four apps a host must survive, in a real browser.
 *
 * Every unit test for this element runs under happy-dom, which has no browsing
 * context: it will render an `<iframe>` element and then never load a document
 * into it, never enforce a `sandbox` attribute, and never apply a Content
 * Security Policy. So the three claims that matter most about this component
 * are precisely the three no unit test can make -
 *
 *   1. a framed app really is isolated (opaque origin, scripts and nothing
 *      else),
 *   2. the declared policy really blocks egress,
 *   3. an app that throws really is contained, rather than taking the host page
 *      with it.
 *
 * - and this file is where they can be made. It records no screenshot: it is
 * a behaviour gate that happens to need a browser, in the shape of
 * `dialog-focus.spec.ts` and `widget-smoke.spec.ts` rather than
 * `visual.spec.ts`.
 *
 * The fixtures are committed documents under `fixtures/mcp-apps/app-host/`,
 * framed through the same `withHostCsp` + `buildMcpAppCsp` path a host uses -
 * not a policy this file writes, which would prove only that this file agrees
 * with itself.
 */
const here = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(here, '../../fixtures/mcp-apps/app-host');

type Scenario = {
  readonly id: string;
  readonly file: string;
  readonly summary: string;
  readonly requestedCapabilities: readonly string[];
  readonly allowedCapabilities: readonly string[];
};

const scenarios: readonly Scenario[] = (
  JSON.parse(readFileSync(join(FIXTURES, 'scenarios.json'), 'utf8')) as {
    scenarios: readonly Scenario[];
  }
).scenarios;

function fixtureDocument(file: string): string {
  return withHostCsp(readFileSync(join(FIXTURES, file), 'utf8'), buildMcpAppCsp());
}

/**
 * A page carrying ONE custom element, built lazily and once per worker.
 *
 * Deliberately not `startHarness`. That helper bundles the whole catalog and
 * launches a throwaway browser just to read back the registered entry names,
 * which is exactly right for a sweep over every component and exactly wrong
 * here: this file needs one element, and `startHarness` runs at module scope,
 * so every worker that merely LOADS this file pays for it. Measured on the
 * widgets config, where this spec sits beside `widget-smoke.spec.ts`: the run
 * went from 1.9s to 35s and pushed widget-smoke's own 30s timeouts over, a
 * different one failing each run. One component through esbuild costs
 * milliseconds and touches no filesystem.
 */
let pageHtml: Promise<string> | undefined;

function appHostPage(): Promise<string> {
  pageHtml ??= (async () => {
    const result = await build({
      stdin: {
        contents: "import './packages/core/src/components/app-host/app-host.js';",
        resolveDir: join(here, '../..'),
        sourcefile: 'app-host-fixture-entry.js',
        loader: 'js',
      },
      bundle: true,
      minify: true,
      // IIFE and es2022 for the same two reasons `tools/visual/page.ts` gives:
      // a file:// or about:blank document has a null origin, so a module script
      // will not run, and below esnext is what makes esbuild lower the standard
      // decorators every component in this catalog uses.
      format: 'iife',
      target: 'es2022',
      write: false,
      loader: { '.css': 'text' },
      define: { 'process.env.NODE_ENV': '"production"' },
      charset: 'ascii',
    });
    const script = result.outputFiles?.[0];
    if (!script) throw new Error('esbuild produced no output for the app-host fixture page');
    return [
      '<!doctype html>',
      '<html lang="en-US"><head><meta charset="utf-8"><title>app-host fixtures</title></head>',
      '<body><div id="app"></div>',
      `<script>${Buffer.from(script.contents).toString('utf8')}</script>`,
      '</body></html>',
    ].join('\n');
  })();
  return pageHtml;
}

type Observed = {
  readonly capabilityRequests: { capability: string; requestId: string }[];
  readonly audit: { capability: string; outcome: string }[];
  readonly loadFailures: { reason: string }[];
  readonly reports: string[];
  /**
   * Errors that reached the HOST document's own handler.
   *
   * Deliberately measured in the page rather than through Playwright's
   * `page.on('pageerror')`. That hook aggregates errors from every frame of the
   * page, the framed app's included, so it reports a contained crash and an
   * escaped one identically - it cannot tell containment from failure, which is
   * the single thing this file exists to check. The top document's own `error`
   * listener can: an exception inside a sandboxed, opaque-origin child never
   * reaches it. (Measured: the naive `pageerror` assertion failed on a crash
   * that was in fact perfectly contained.)
   */
  readonly hostWindowErrors: string[];
};

/**
 * Mounts the element by hand rather than through the harness query string.
 *
 * The catalog `render()` covers the declarative props; `appDocument` is a
 * property, deliberately not an attribute (a whole document does not belong in
 * markup), so the only way to hand a real app to the element is imperatively -
 * which is also how the desktop and the dojo will do it.
 */
async function mountScenario(page: Page, scenario: Scenario): Promise<void> {
  await page.setContent(await appHostPage());
  await page.waitForFunction(() => customElements.get('aui-app-host') !== undefined);

  await page.evaluate(
    ({ id, html, requested, allowed }) => {
      const app = document.querySelector('#app');
      if (!app) throw new Error('missing app mount');
      app.replaceChildren();

      const observed = {
        capabilityRequests: [] as unknown[],
        audit: [] as unknown[],
        loadFailures: [] as unknown[],
        reports: [] as string[],
        hostWindowErrors: [] as string[],
      };
      (window as unknown as { __observed: typeof observed }).__observed = observed;
      window.addEventListener('error', (event) => observed.hostWindowErrors.push(event.message));
      window.addEventListener('unhandledrejection', (event) =>
        observed.hostWindowErrors.push(String(event.reason)),
      );

      const host = document.createElement('aui-app-host') as HTMLElement & {
        resourceUri: string;
        appName: string;
        appSource: string;
        requestedCapabilities: readonly string[];
        allowedCapabilities: readonly string[];
        appDocument: string;
      };
      host.resourceUri = `ui://aui/${id}`;
      host.appName = `${id} fixture`;
      host.appSource = 'The app-host fixture corpus';
      host.requestedCapabilities = requested;
      host.allowedCapabilities = allowed;
      host.appDocument = html;

      host.addEventListener('aui-app-capability-requested', (event) =>
        observed.capabilityRequests.push((event as CustomEvent).detail),
      );
      host.addEventListener('aui-app-audit-recorded', (event) =>
        observed.audit.push((event as CustomEvent).detail),
      );
      host.addEventListener('aui-app-load-failed', (event) =>
        observed.loadFailures.push((event as CustomEvent).detail),
      );
      // The raw channel, so a fixture that reports something the element chose
      // to ignore is still visible to the assertions below.
      window.addEventListener('message', (event) => {
        const data = event.data as { channel?: string; kind?: string; reason?: string } | null;
        if (data && data.channel === 'aui-app-host') {
          observed.reports.push(`${data.kind ?? '?'}:${data.reason ?? ''}`);
        }
      });

      app.append(host);
    },
    {
      id: scenario.id,
      html: fixtureDocument(scenario.file),
      requested: scenario.requestedCapabilities,
      allowed: scenario.allowedCapabilities,
    },
  );
}

function observe(page: Page): Promise<Observed> {
  return page.evaluate(() => (window as unknown as { __observed: Observed }).__observed);
}

function frameAttributes(page: Page) {
  return page.locator('aui-app-host').evaluate((host) => {
    const frame = host.shadowRoot?.querySelector('iframe');
    return frame
      ? { sandbox: frame.getAttribute('sandbox'), allow: frame.getAttribute('allow') }
      : null;
  });
}

test('the corpus covers the four apps a host must survive', () => {
  expect(scenarios.map((scenario) => scenario.id).sort()).toEqual([
    'benign',
    'crashing',
    'csp-violation',
    'denied-capability',
  ]);
  for (const scenario of scenarios) expect(scenario.summary, scenario.id).toMatch(/\S/);
});

test('a benign app runs, framed with scripts and nothing else, and asks for nothing', async ({
  page,
}) => {
  await mountScenario(page, scenarios.find((s) => s.id === 'benign')!);
  await page.waitForFunction(
    () => (window as unknown as { __observed: Observed }).__observed.reports.includes('ready:'),
  );

  const attributes = await frameAttributes(page);
  expect(attributes?.sandbox).toBe('allow-scripts');
  // The one attribute value worth asserting by absence: allow-scripts together
  // with allow-same-origin hands the framed document its own real origin back
  // and voids the isolation entirely.
  expect(attributes?.sandbox).not.toContain('same-origin');
  expect(attributes?.allow).toBe('');

  const observed = await observe(page);
  expect(observed.capabilityRequests).toEqual([]);
  expect(observed.audit).toEqual([]);
  expect(observed.hostWindowErrors).toEqual([]);
});

test('an app is denied by default: the request leaves as an event and the denial is recorded', async ({
  page,
}) => {
  await mountScenario(page, scenarios.find((s) => s.id === 'denied-capability')!);
  await page.waitForFunction(
    () =>
      (window as unknown as { __observed: Observed }).__observed.capabilityRequests.length === 1,
  );

  const observed = await observe(page);
  expect(observed.capabilityRequests[0]).toMatchObject({
    capability: 'commit-edits-on-grant',
    requestId: 'fixture-denied-1',
  });
  expect(observed.audit).toEqual([
    expect.objectContaining({ capability: 'commit-edits-on-grant', outcome: 'blocked' }),
  ]);

  // The consent boundary, in a real browser: the element asked, and drew no
  // control that answers. `tools/guards/consent-boundary.test.ts` makes this
  // claim catalog-wide; this makes it against rendered DOM.
  const decisionControls = await page.locator('aui-app-host').evaluate((host) =>
    [...(host.shadowRoot?.querySelectorAll('button, a[href], input, select, textarea') ?? [])]
      .map((node) => (node.textContent ?? '').trim().toLowerCase())
      .filter((label) =>
        /approve|decline|deny|reject|confirm|allow|authoris|authoriz|consent|permit/u.test(label),
      ),
  );
  expect(decisionControls).toEqual([]);
});

test('a crashing app is contained: the host reports it and the host document is untouched', async ({
  page,
}) => {
  await mountScenario(page, scenarios.find((s) => s.id === 'crashing')!);
  await page.waitForFunction(
    () => (window as unknown as { __observed: Observed }).__observed.loadFailures.length === 1,
  );

  // Contained, not propagated: the throw happened in an opaque-origin child and
  // must never have reached the document hosting it. See `hostWindowErrors` for
  // why this is measured in the page rather than through `page.on('pageerror')`.
  const contained = await observe(page);
  expect(contained.hostWindowErrors, contained.hostWindowErrors.join('\n')).toEqual([]);
  // Non-vacuity: the app really did crash, and really did say so.
  expect(contained.reports.some((report) => report.startsWith('error:the app threw'))).toBe(true);

  // The frame is gone and the person is given the two things they can do, both
  // of which are requests the host decides on.
  const failure = await page.locator('aui-app-host').evaluate((host) => ({
    framed: host.shadowRoot?.querySelector('iframe') !== null,
    role: host.shadowRoot?.querySelector('[part="failure"]')?.getAttribute('role') ?? null,
    announced: host.shadowRoot?.querySelector('.surface-live-alert')?.textContent?.trim() ?? '',
    detail: host.shadowRoot?.querySelector('.failure-detail')?.textContent?.trim() ?? '',
    actions: [...(host.shadowRoot?.querySelectorAll('[part$="-button"]') ?? [])].map((node) =>
      node.getAttribute('part'),
    ),
  }));
  expect(failure.framed).toBe(false);
  // The announcement lives on the surface's live channel, and ONLY there - a
  // role on the visible block too is the same failure heard twice.
  expect(failure.role).toBeNull();
  expect(failure.announced).toContain('This app could not start');
  expect(failure.detail).not.toMatch(/something went wrong|an error occurred|sorry/iu);
  expect(failure.actions).toEqual(['reload-button', 'open-externally-button']);
});

/**
 * The `connect-src 'none'` claim `SUPPORT.md` makes, measured rather than
 * inferred. A parent cannot see inside an opaque-origin frame, so the fixture
 * reports its own outcome: if it ever reports `blocked=false`, the policy
 * stopped being true and the claim is no longer one this library can make.
 */
test('the declared policy blocks the egress a framed app attempts', async ({ page }) => {
  await mountScenario(page, scenarios.find((s) => s.id === 'csp-violation')!);
  await page.waitForFunction(() =>
    (window as unknown as { __observed: Observed }).__observed.reports.some((report) =>
      report.startsWith('error:egress attempt'),
    ),
  );

  const observed = await observe(page);
  const egress = observed.reports.find((report) => report.startsWith('error:egress attempt'));
  expect(egress).toContain('connect blocked=true');
  expect(egress).toContain('image blocked=true');
  expect(buildMcpAppCsp()).toContain("connect-src 'none'");
});
