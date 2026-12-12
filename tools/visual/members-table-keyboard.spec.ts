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
  const member = {
    id: 'rivera',
    name: 'Alexandria Martínez Rivera',
    email: 'alex.rivera@northwind.example',
    role: 'Regional operations manager',
    standing: 'invited',
  };
  await page.setViewportSize({ width: 390, height: 680 });
  await page.goto(PAGE_URL);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');

  const component = page.locator('aui-members-table');
  await component.evaluate((element, record) => {
    Object.assign(element, { members: [record] });
    element.addEventListener('aui-members-table-menu-requested', event => {
      if (event instanceof CustomEvent) element.setAttribute('data-menu-requested', event.detail.id);
    });
  }, member);
  const table = page.getByRole('table', { name: 'People with access' });
  expect(await table.evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(390);
  const row = table.getByRole('row').filter({ hasText: member.name });
  for (const value of [member.name, member.email, member.role]) {
    const text = row.getByText(value, { exact: true }).filter({ visible: true });
    await expect(text).toBeVisible();
    expect(await text.evaluate(element => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const { right } = range.getBoundingClientRect();
      return range.getClientRects().length === 1 && right <= element.getBoundingClientRect().right + 1;
    }), `The narrow row should show the entire ${value} on one line`).toBe(true);
  }
  await expect(table.getByRole('columnheader')).toHaveCount(2);
  const identity = row.getByRole('cell').first();
  const details = await identity.ariaSnapshot();
  for (const value of [member.name, member.email, member.role, member.standing]) {
    expect(details).toContain(value);
  }
  await page.keyboard.press('Tab');
  const action = row.getByRole('button', { name: `Manage ${member.name}` });
  await expect(action).toBeFocused();
  const bounds = await action.boundingBox();
  expect(bounds?.width).toBeGreaterThanOrEqual(44);
  expect(bounds && bounds.x + bounds.width).toBeLessThanOrEqual(390);
  await page.keyboard.press('Enter');
  await expect(component).toHaveAttribute('data-menu-requested', member.id);

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(table.getByRole('columnheader')).toHaveCount(4);
  await expect(action).toBeFocused();
});
