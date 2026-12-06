import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * The dojo smoke gate: the three protocol paths, driven through the FINISHED
 * build over HTTP at the route the deployed site mounts it at.
 *
 * Every assertion below is chosen so a deliberate one-line break falsifies it —
 * a smoke that only asserts "the page loaded" is the green-test-that-never-could-
 * have-failed this repository has an incident about. The red-first transcripts
 * are in the PR body; each test names the break that proves it.
 *
 * What it does NOT do: take a screenshot or record a baseline. That is
 * `playwright.config.ts`'s job and this suite has no business owning pixels.
 */

const DOJO = '/catalog/dojo/';

/** Fails the test on the first console error, rather than at the end on a count. */
function failOnConsoleError(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  return errors;
}

async function openDojo(page: Page): Promise<string[]> {
  const errors = failOnConsoleError(page);
  await page.goto(DOJO);
  await page.waitForSelector('.masthead-title');
  return errors;
}

async function selectTab(page: Page, label: string): Promise<void> {
  await page.getByRole('tab', { name: label, exact: true }).click();
  await expect(page.locator(`#panel-${label.toLowerCase().replace(' ', '-')}`)).toBeVisible();
}

test('the page loads with no console error and no unhandled rejection', async ({ page }) => {
  /**
   * The scenario index used to 404 on purpose on this branch — the corpus was
   * reverted out of tracking by `ad999e2` — but `fixtures/scenarios.json` is
   * published now that this branch has absorbed `integration/agent-workbench-w2`
   * (the fixtures lane, #178), so `fetchScenarioIndex` reads it over HTTP with
   * no 404. Any 404 here is unexplained and fails the test, which is the point:
   * a page that silently swallows a missing `dojo.js` is worse than one that
   * fails loudly.
   */
  const notFound: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 400) notFound.push(new URL(response.url()).pathname);
  });

  // Break to prove red: remove `mounted` from `app.ts` and the first tab render
  // throws `Cannot access 'current' before initialization` here — which is
  // exactly how that defect was found.
  const errors = await openDojo(page);
  await expect(page.locator('.masthead-title')).toHaveText('Workbench dojo');
  expect(notFound, 'no request should 404 once the scenario index is published').toEqual([]);
  expect(errors, errors.join('\n')).toEqual([]);
});

test('a published scenario index renders its scenario list, not the empty state', async ({ page }) => {
  await openDojo(page);
  // `fixtures/scenarios.json` is published now that this branch has absorbed
  // `integration/agent-workbench-w2`, so the scenarios panel must render the
  // real list rather than the `empty` state `ad999e2`'s absence used to force.
  // Break to prove red: change `fetchScenarioIndex` to always return `absent`
  // and this reads the empty state instead.
  const block = page.locator('.scenarios .state');
  await expect(block).toBeHidden();
  const source = JSON.parse(readFileSync(new URL('../../fixtures/scenarios.json', import.meta.url), 'utf8')) as {
    scenarios: readonly { label: string }[];
  };
  expect(source.scenarios.length).toBeGreaterThan(0);
  await expect(page.locator('.scenario-list .scenario-label')).toHaveText(source.scenarios.map(entry => entry.label));
  // The published index uses the reverted wave-1 field names (`protocol`,
  // `planScenario`, `terminalState`) rather than this module's agreed shape;
  // `scenario-source.ts`'s alias table absorbs them and REPORTS every alias it
  // went through, so the compatibility layer cannot become permanent by
  // silence. Break to prove red: stop recording an alias in `field()` and this
  // note goes missing while the list still renders.
  await expect(page.locator('.scenarios .note')).toContainText('compatibility aliases');
});

test('the shared control bar reaches the stage, including locale and direction', async ({ page }) => {
  await openDojo(page);
  const stage = page.locator('#panel-ag-ui .stage');
  await expect(stage).toHaveAttribute('dir', 'ltr');

  await page.getByLabel('Locale').selectOption('ar-EG');
  // Break to prove red: drop the `element.dir = stageDirection(settings)` line
  // in `applyStage` and this stays `ltr`.
  await expect(stage).toHaveAttribute('dir', 'rtl');
  await expect(stage).toHaveAttribute('lang', 'ar-EG');

  await page.getByLabel('Theme').selectOption('light');
  await expect(stage).toHaveAttribute('data-theme', 'light');

  await page.getByLabel('Text scale').selectOption('160%');
  await expect(stage).toHaveAttribute(
    'style',
    /--aui-text-scale:\s*1\.6/,
  );
});

test('AG-UI replays through the real store and scrubs both ways without remounting', async ({ page }) => {
  await openDojo(page);
  const panel = page.locator('#panel-ag-ui');
  const transcript = panel.locator('aui-transcript');

  // Mark the element so a remount is detectable: a remount loses the property.
  await transcript.evaluate((element: Element & { dojoMark?: number }) => {
    element.dojoMark = 1;
  });

  const step = panel.getByRole('button', { name: 'Step', exact: true });
  for (let index = 0; index < 25; index += 1) await step.click();
  await expect(panel.locator('.scrubber-readout')).toHaveText('25 / 25 events');

  // The run really ran: the store's own terminal state, not a rendered guess.
  await expect(panel.locator('.diagnostics')).toContainText('"status": "completed"');
  await expect(panel.locator('aui-tool-call-card')).toHaveCount(1);

  const back = panel.getByRole('button', { name: 'Step back', exact: true });
  for (let index = 0; index < 25; index += 1) await back.click();
  await expect(panel.locator('.scrubber-readout')).toHaveText('0 / 25 events');

  // Break to prove red: replace `store.reset(ladder[index])` in `replay.ts`'s
  // `stepBack` with a reset-and-replay from zero, and the marked element is
  // still the same node — but swap the binding for a `replaceChildren` render
  // and this fails, which is the property audit C item 5 is about.
  await expect(
    transcript.evaluate((element: Element & { dojoMark?: number }) => element.dojoMark),
  ).resolves.toBe(1);
});

test('an approval decision made in the card’s actions slot drives the real store', async ({ page }) => {
  await openDojo(page);
  const panel = page.locator('#panel-ag-ui');
  const step = panel.getByRole('button', { name: 'Step', exact: true });
  for (let index = 0; index < 18; index += 1) await step.click();

  // Audit C item 2: real, clickable controls in the projected-children slot,
  // not one hardcoded placeholder string.
  const approve = panel.locator('aui-approval-card > [slot="actions"]', { hasText: 'Approve' });
  await expect(approve).toBeVisible();
  await expect(panel.locator('.approval-host')).toBeVisible();
  await approve.click();

  // Break to prove red: make `decide()` log without dispatching and the
  // approval block stays visible because the store never changed.
  await expect(panel.locator('.approval-host')).toBeHidden();
  await expect(panel.locator('.note')).toContainText('ahead of the recording');
});

test('an injected malformed frame is refused by the real parser', async ({ page }) => {
  await openDojo(page);
  const panel = page.locator('#panel-ag-ui');
  await panel.getByRole('button', { name: 'Step', exact: true }).click();
  await panel.getByRole('button', { name: 'Malformed event' }).click();
  // Break to prove red: make `malformedAgUiFrame()` return a valid
  // `RUN_STARTED` and the rejected count stays at zero.
  await expect(panel.locator('.diagnostics')).toContainText('"rejectedEventCount": 1');
});

test('A2UI validates against the runtime’s own schema and survives a refusal', async ({ page }) => {
  await openDojo(page);
  await selectTab(page, 'A2UI');
  const panel = page.locator('#panel-a2ui');

  await expect(panel.locator('.validation-summary')).toContainText('1 of 1 message(s) accepted');
  await expect(panel.locator('.stage-a2ui aui-surface-shell')).toBeVisible();
  await expect(panel.locator('.stage-a2ui aui-approval-card')).toBeVisible();

  await panel.getByRole('button', { name: 'Inject malformed message' }).click();

  // The refusal is the PAYLOAD's, reported with the runtime's own JSON pointer,
  // and the surface built so far is still on screen. Break to prove red: apply
  // into a fresh runtime unconditionally instead of staging it, and the shell
  // disappears when a message is refused.
  await expect(panel.locator('.validation-problem').first()).toContainText(
    '/updateComponents/components/0/component',
  );
  await expect(panel.locator('.stage-a2ui aui-surface-shell')).toBeVisible();
  await expect(panel.locator('.validation-summary')).toContainText('1 of 2 message(s) accepted');
});

test('an MCP app is framed under the CSP the builders produced, and asks for access it is denied', async ({
  page,
}) => {
  await openDojo(page);
  await selectTab(page, 'MCP Apps');
  const panel = page.locator('#panel-mcp-apps');

  const frame = page.locator('aui-app-host iframe');
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
  // `allow-same-origin` must stay absent: with `allow-scripts` it voids the
  // isolation the element exists to provide (`host.ts`, STRICT_SANDBOX_TOKENS).
  await expect(frame).not.toHaveAttribute('sandbox', /allow-same-origin/);
  await expect(panel.locator('.diagnostics')).toContainText("default-src 'none'");
  await expect(panel.locator('.diagnostics')).toContainText("connect-src 'none'");
  await expect(panel.locator('.handshake-step').last()).toContainText('app reported ready');

  await panel.locator('select').selectOption('capability');
  // The request crosses a real sandbox boundary and the element denies it,
  // because the host has granted nothing. Break to prove red: seed
  // `grants` with the capability and the prompt renders already-granted.
  await expect(panel.locator('.handshake-step').last()).toContainText(
    'app asked for write-clipboard-on-grant',
  );
  const permission = panel.locator('.permission', { hasText: 'clipboard' });
  await expect(permission).toHaveAttribute('data-granted', 'false');
  await permission.getByRole('button', { name: 'Grant' }).click();
  await expect(permission).toHaveAttribute('data-granted', 'true');
  await expect(panel.locator('.diagnostics')).toContainText('write-clipboard-on-grant');
});

test('a widget that fails is contained, and says what failed in its own words', async ({ page }) => {
  await openDojo(page);
  await selectTab(page, 'MCP Apps');
  const panel = page.locator('#panel-mcp-apps');
  await panel.locator('select').selectOption('crashing');

  // Break to prove red: swallow `aui-app-load-failed` in the tab and the
  // state block never reaches `error`.
  const block = panel.locator('.state[role="status"]');
  await expect(block).toHaveAttribute('data-kind', 'error');
  await expect(block).toContainText('ran out of memory on row 41,200');
  // The page itself is still alive: a contained crash must not take the host
  // surface with it.
  await expect(page.locator('.masthead-title')).toBeVisible();
});

test('the widget documents really are served from the frames route', async ({ page, request }) => {
  await openDojo(page);
  // The route is agreed and load-bearing — another session scopes a header
  // carve-out to exactly `/catalog/dojo/` and `/catalog/dojo/frames/*`. Break to
  // prove red: emit the documents anywhere else in `build.mjs` and this 404s.
  for (const name of ['benign', 'capability', 'crashing']) {
    const response = await request.get(`${DOJO}frames/${name}.html`);
    expect(response.status(), `${name}.html is served`).toBe(200);
    expect(await response.text()).toContain('<!doctype html>');
  }
});
