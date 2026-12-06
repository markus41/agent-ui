import { expect, test, type Page } from '@playwright/test';
import { readFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildCrossProtocolPage } from './cross-protocol-page.js';

const here = dirname(fileURLToPath(import.meta.url));
const workerSlot = process.env.TEST_PARALLEL_INDEX ?? 'main';
const outDir = join(here, '../../node_modules/.cache', `cross-protocol-${workerSlot}`);
const pagePath = join(outDir, 'page.html');
mkdirSync(outDir, { recursive: true });
writeFileSync(pagePath, await buildCrossProtocolPage(), 'utf8');
const PAGE_URL = pathToFileURL(pagePath).href;
const AXE_SOURCE = readFileSync(join(here, '../../node_modules/axe-core/axe.min.js'), 'utf8');
const PATHS = ['direct', 'ag-ui', 'a2ui', 'mcp-apps'] as const;

async function openScenario(page: Page): Promise<string[]> {
  const consoleProblems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      consoleProblems.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on('pageerror', (error) => consoleProblems.push(`pageerror: ${error.message}`));
  await page.goto(PAGE_URL);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  return consoleProblems;
}

test('renders equivalent production semantics, state, personalization, and accessibility', async ({
  page,
}) => {
  const consoleProblems = await openScenario(page);
  await expect(page).toHaveTitle('Cross-protocol render equivalence');
  await expect(page.getByRole('heading', { name: 'Cross-protocol render equivalence' })).toBeVisible();
  await expect(page.getByText('Synthetic, content-safe approval scenario through the production adapters.')).toBeVisible();

  const semantics = [];
  for (const path of PATHS) {
    const lane = page.locator(`[data-path="${path}"]`);
    await expect(lane).toHaveAttribute('role', 'group');
    await expect(lane).toHaveAttribute('aria-label', 'Pending tool approval');
    await expect(lane.locator('aui-tool-call-card')).toHaveCount(1);
    await expect(lane.getByRole('button', { name: 'Run it', exact: true })).toBeVisible();
    await expect(lane.getByRole('button', { name: "Don't run it", exact: true })).toBeVisible();
    semantics.push(
      await lane.locator('aui-tool-call-card').evaluate((element) => {
        const root = element.shadowRoot;
        const summary = root?.querySelector<HTMLButtonElement>('.summary');
        return {
          toolName: root?.querySelector('.name')?.textContent?.trim(),
          headline: root?.querySelector('.headline')?.textContent?.trim(),
          phase: root?.querySelector<HTMLElement>('.card')?.dataset['phase'],
          expanded: summary?.getAttribute('aria-expanded'),
          payloadSections: root?.querySelectorAll('pre').length,
          density: getComputedStyle(element).getPropertyValue('--aui-density').trim(),
          textScale: getComputedStyle(element).getPropertyValue('--aui-text-scale').trim(),
        };
      }),
    );
  }
  expect(semantics).toEqual(Array.from({ length: 4 }, () => ({
    toolName: 'generate_release_notes',
    headline: 'Generate content-safe release notes for the reviewed changes.',
    phase: 'awaiting-approval',
    expanded: 'true',
    payloadSections: 0,
    density: '0.85',
    textScale: '1.1',
  })));

  const a2uiRoot = page.locator('[data-path="a2ui"] [data-a2ui-root]');
  await expect(a2uiRoot).toHaveAttribute('data-a2ui-surface', 'a2ui');
  await expect(a2uiRoot).toHaveAttribute('data-a2ui-component', 'root');
  await expect(a2uiRoot).toHaveAttribute('aria-label', 'Pending tool approval');
  await expect(a2uiRoot).toHaveAttribute(
    'aria-description',
    'Review the content-safe operation before it runs.',
  );
  await expect(a2uiRoot).toHaveAttribute('aria-live', 'polite');
  const mcpLane = page.locator('[data-path="mcp-apps"]');
  await expect(mcpLane).toHaveAttribute('data-host', 'mcp-apps');
  await expect(mcpLane).toHaveAttribute('data-theme', 'dark');
  await expect(mcpLane).toHaveAttribute('lang', 'en-US');

  const runtimeEvidence = await page.evaluate(() => window.__PROTOCOL_ACCEPTANCE__);
  expect(runtimeEvidence.errors).toEqual([]);
  expect(runtimeEvidence.agUi).toEqual({
    eventCount: 4,
    rejectedEventCount: 0,
    validationIssueCount: 0,
  });
  expect(runtimeEvidence.a2ui).toEqual({ revision: 3, errorCount: 0 });
  expect(runtimeEvidence.mcpApps).toEqual({
    state: 'connected',
    theme: 'dark',
    locale: 'en-US',
    displayMode: 'inline',
  });
  expect(runtimeEvidence.personalization).toEqual({ accepted: true, rejectedUnsafe: true });

  await page.addScriptTag({ content: AXE_SOURCE });
  const violations = await page.evaluate(async () => {
    // @ts-expect-error axe is injected into the page above.
    const result = await axe.run(document, { resultTypes: ['violations'] });
    return result.violations.map((violation: { id: string; nodes: unknown[] }) => ({
      id: violation.id,
      nodes: violation.nodes.length,
    }));
  });
  expect(violations).toEqual([]);
  expect(consoleProblems).toEqual([]);
});

test('carries the same composed decision through direct, AG-UI, A2UI, and MCP Apps boundaries', async ({
  page,
}) => {
  const consoleProblems = await openScenario(page);
  for (const path of PATHS) {
    await page
      .locator(`[data-path="${path}"]`)
      .getByRole('button', { name: 'Run it', exact: true })
      .click();
  }
  await page.waitForFunction(() => {
    const acceptance = window.__PROTOCOL_ACCEPTANCE__;
    return (
      acceptance.browserActions['direct']?.length === 1 &&
      acceptance.browserActions['ag-ui']?.length === 1 &&
      acceptance.browserActions['a2ui']?.length === 1 &&
      acceptance.browserActions['mcp-apps']?.length === 1 &&
      acceptance.routedActions['a2ui']?.length === 1 &&
      acceptance.routedActions['mcp-apps']?.length === 1 &&
      acceptance.hostRequests.some(
        (request) =>
          typeof request === 'object' &&
          request !== null &&
          Reflect.get(request, 'method') === 'ui/update-model-context',
      )
    );
  });

  const evidence = await page.evaluate(() => window.__PROTOCOL_ACCEPTANCE__);
  const decision = [{ action: 'approve', toolName: 'generate_release_notes' }];
  for (const path of PATHS) expect(evidence.browserActions[path]).toEqual(decision);
  for (const path of PATHS) {
    await expect(page.locator(`[data-path="${path}"] [data-event-receipt]`)).toHaveText(
      'approve · generate_release_notes',
    );
  }
  expect(evidence.routedActions['a2ui']).toEqual(decision);
  expect(evidence.routedActions['mcp-apps']).toEqual(decision);
  expect(
    evidence.hostRequests.map((request) =>
      typeof request === 'object' && request !== null ? Reflect.get(request, 'method') : undefined,
    ),
  ).toContain('ui/update-model-context');
  expect(consoleProblems).toEqual([]);
});

test.afterAll(() => {
  // fullyParallel can schedule this spec's tests as separate groups in one
  // cached worker module. Removing the shared page after the first group makes
  // the later group fail with ERR_FILE_NOT_FOUND, so clean up only when the
  // worker process that owns the page exits.
  process.once('exit', () => rmSync(outDir, { recursive: true, force: true }));
});
