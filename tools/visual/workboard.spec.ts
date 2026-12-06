import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { startHarness } from './harness.js';

/**
 * The workboard surfaces in a real browser: the keyboard and pointer paths a
 * happy-dom test can only simulate (real focus, real layout rects, a real
 * modal `<dialog>`), plus axe over the rendered result.
 */
const harness = await startHarness('workboard');
const axe = readFileSync(new URL('../../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');

async function open(page: Page, entry: string): Promise<void> {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto(`${harness.pageUrl}?entry=${entry}&theme=light&brand=inherit-host&mode=inline&state=ready`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
}

async function violations(page: Page, selector: string): Promise<string[]> {
  await page.addScriptTag({ content: axe });
  return page.evaluate(async (target) => {
    const runtime = window as unknown as {
      axe: { run: (context: unknown) => Promise<{ violations: Array<{ id: string }> }> };
    };
    const result = await runtime.axe.run(document.querySelector(target));
    return result.violations.flatMap((violation) =>
      (violation as unknown as { nodes: Array<{ target: unknown; failureSummary: string }> }).nodes.map(
        (node) => `${violation.id} ${JSON.stringify(node.target)} ${node.failureSummary}`,
      ));
  }, selector);
}

test('kanban moves a card by keyboard and by pointer without mutating its own data', async ({ page }) => {
  await open(page, 'Kanban');
  const board = page.locator('aui-kanban');
  await board.evaluate((element) => {
    (window as unknown as { moves: unknown[] }).moves = [];
    element.addEventListener('aui-kanban-card-move-requested', (event) =>
      (window as unknown as { moves: unknown[] }).moves.push((event as CustomEvent).detail));
  });

  const handle = board.locator('button.grab[data-card-id="t1"]');
  await handle.focus();
  await page.keyboard.press('Space');
  await expect(handle).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(board.locator('[data-column-id="doing"] .drop-indicator')).toHaveCount(1);
  await expect(board.locator('[part="announcer"]')).toContainText('over its limit of 1');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Space');
  await expect(handle).toBeFocused();
  expect(await page.evaluate(() => (window as unknown as { moves: unknown[] }).moves)).toEqual([
    { cardId: 't1', fromColumn: 'todo', toColumn: 'doing', index: 1 },
  ]);
  await expect(board.locator('[data-column-id="todo"] .card')).toHaveCount(2);

  const source = board.locator('.card[data-card-id="t2"] .grab');
  const target = board.locator('[data-column-id="done"] .empty');
  const from = (await source.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await expect(board.locator('[data-column-id="done"] .drop-indicator')).toHaveCount(1);
  await page.mouse.up();
  expect(await page.evaluate(() => (window as unknown as { moves: unknown[] }).moves)).toContainEqual({
    cardId: 't2', fromColumn: 'todo', toColumn: 'done', index: 0,
  });

  expect(await violations(page, 'aui-kanban')).toEqual([]);
});

test('command palette is a working combobox inside a modal dialog', async ({ page }) => {
  await open(page, 'CommandPalette');
  const palette = page.locator('aui-command-palette');
  const input = palette.locator('input[role="combobox"]');
  await palette.evaluate((element) => {
    const events: unknown[] = [];
    (window as unknown as { paletteEvents: unknown[] }).paletteEvents = events;
    for (const name of ['aui-command-palette-command-selected', 'aui-command-palette-dismissed']) {
      element.addEventListener(name, (event) => events.push({ name, detail: (event as CustomEvent).detail }));
    }
  });
  const events = () => page.evaluate(() => (window as unknown as { paletteEvents: unknown[] }).paletteEvents);

  await expect(input).toBeFocused();
  await input.fill('');
  await input.pressSequentially('audit');
  await expect(palette.locator('[role="option"]')).toHaveCount(1);
  await expect(palette.locator('mark')).toHaveText('audit');
  await page.keyboard.press('ArrowDown');
  const active = await input.getAttribute('aria-activedescendant');
  expect(active).toBeTruthy();
  await expect(palette.locator(`[id="${active}"]`)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  expect(await events()).toEqual([{ name: 'aui-command-palette-command-selected', detail: { id: 'p-audit', group: 'projects', query: 'audit' } }]);
  await expect(input).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(input).toHaveValue('');
  await page.keyboard.press('Escape');
  expect((await events()).at(-1)).toEqual({ name: 'aui-command-palette-dismissed', detail: { reason: 'escape' } });
  await expect(palette.locator('dialog')).toHaveAttribute('open', '');

  expect(await violations(page, 'aui-command-palette')).toEqual([]);
});

test('data grid formats by declared rules and activates rows from the keyboard', async ({ page }) => {
  await open(page, 'DataGrid');
  const grid = page.locator('aui-data-grid');
  await grid.evaluate(async (element) => {
    const el = element as HTMLElement & { updateComplete: Promise<unknown> };
    Object.assign(el, {
      rowActivation: 'double-click',
      rowKey: 'customer',
      formatting: [{ key: 'amount', op: 'gt', value: 10000, tone: 'danger', scope: 'row', label: 'Large balance' }],
    });
    await el.updateComplete;
    (window as unknown as { rows: unknown[] }).rows = [];
    el.addEventListener('aui-data-grid-row-activated', (event) =>
      (window as unknown as { rows: unknown[] }).rows.push((event as CustomEvent).detail));
  });
  await expect(grid.locator('tbody tr[data-tone="danger"]')).toHaveCount(2);
  const tint = await grid.locator('tbody tr[data-tone="danger"]').first().evaluate((row) => getComputedStyle(row).backgroundColor);
  expect(tint).not.toBe('rgba(0, 0, 0, 0)');

  await grid.locator('tbody tr').first().focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await grid.locator('tbody tr').nth(2).dblclick();
  expect(await page.evaluate(() => (window as unknown as { rows: unknown[] }).rows)).toEqual([
    { key: 'Contoso', index: 1, trigger: 'keyboard' },
    { key: 'Fabrikam', index: 2, trigger: 'pointer' },
  ]);

  expect(await violations(page, 'aui-data-grid')).toEqual([]);
});
