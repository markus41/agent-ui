import { test, expect } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('members-table-keyboard');
const PAGE_URL = `${harness.pageUrl}?${new URLSearchParams({
  entry: 'MembersTable',
  theme: 'light',
  brand: 'inherit-host',
  mode: 'inline',
  state: 'ready',
})}`;

test('native table actions follow the browser keyboard model', async ({ page }) => {
  await page.goto(PAGE_URL);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');

  const table = page.getByRole('table', { name: 'People with access' });
  await expect(table).toHaveCount(1);
  await expect(page.getByRole('grid')).toHaveCount(0);
  for (const heading of ['Name', 'Role', 'Status', 'Actions']) {
    await expect(table.getByRole('columnheader', { name: heading })).toHaveCount(1);
  }

  const component = page.locator('aui-members-table');
  await component.evaluate((element) => {
    const target = window as typeof window & { __MEMBERS_MENU_EVENTS__?: unknown[] };
    target.__MEMBERS_MENU_EVENTS__ = [];
    element.addEventListener('aui-members-table-menu-requested', (event) => {
      target.__MEMBERS_MENU_EVENTS__?.push((event as CustomEvent).detail);
    });
  });

  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Manage Markus Ahling' })).toBeFocused();
  await page.keyboard.press('Enter');

  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Manage Alec Brandt' })).toBeFocused();
  await page.keyboard.press('Space');

  expect(
    await page.evaluate(() =>
      (window as typeof window & { __MEMBERS_MENU_EVENTS__?: unknown[] }).__MEMBERS_MENU_EVENTS__,
    ),
  ).toEqual([
    { id: 'm1', name: 'Markus Ahling' },
    { id: 'm2', name: 'Alec Brandt' },
  ]);
  await expect(page.locator('aui-menu')).toHaveCount(0);
});

test('narrow tables group access details with the person and keep their row action visible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 680 });
  await page.goto(PAGE_URL);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');

  const table = page.getByRole('table', { name: 'People with access' });
  expect(await table.evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(390);
  await expect(table.getByRole('columnheader')).toHaveCount(2);
  const row = table.getByRole('row').filter({ hasText: 'Markus Ahling' });
  const identity = row.getByRole('cell').first();
  await expect(identity.getByText('Owner', { exact: true })).toBeVisible();
  await expect(identity.getByText('active', { exact: true })).toBeVisible();
  expect(await identity.getByText('Markus Ahling', { exact: true }).evaluate(element => {
    const text = document.createRange();
    text.selectNodeContents(element);
    return text.getClientRects().length;
  })).toBe(1);
  await page.keyboard.press('Tab');
  const action = row.getByRole('button', { name: 'Manage Markus Ahling' });
  await expect(action).toBeFocused();
  const bounds = await action.boundingBox();
  expect(bounds?.width).toBeGreaterThanOrEqual(44);
  expect(bounds && bounds.x + bounds.width).toBeLessThanOrEqual(390);

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(table.getByRole('columnheader')).toHaveCount(4);
  await expect(action).toBeFocused();
});
