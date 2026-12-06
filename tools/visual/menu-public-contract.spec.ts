import { expect, test } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('menu-public-contract');

test('compact menu exposes panel identity and wraps a destructive confirmation label', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto(`${harness.pageUrl}?${new URLSearchParams({
    entry: 'Menu',
    theme: 'light',
    brand: 'inherit-host',
    mode: 'inline',
    state: 'ready',
  })}`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');

  await page.evaluate(async () => {
    const app = document.querySelector('#app');
    if (!app) throw new Error('missing app mount');
    const style = document.createElement('style');
    style.textContent = `
      aui-menu::part(panel) { inline-size: 14rem; max-inline-size: 14rem; }
      aui-menu::part(label) { overflow: visible; text-overflow: clip; white-space: normal; }
    `;
    const trigger = document.createElement('button');
    trigger.id = 'account-trigger';
    trigger.textContent = 'Account actions';
    trigger.setAttribute('aria-controls', 'account-menu');
    const menu = document.createElement('aui-menu') as HTMLElement & {
      items: unknown[];
      open: boolean;
      panelId: string;
      labelledBy: string;
      updateComplete: Promise<unknown>;
    };
    Object.assign(menu, {
      open: true,
      panelId: 'account-menu',
      labelledBy: 'account-trigger',
      items: [{
        id: 'delete',
        label: 'Click again to permanently delete this workspace and all member access',
        destructive: true,
      }],
    });
    app.replaceChildren(style, trigger, menu);
    await menu.updateComplete;
  });

  const panel = page.locator('aui-menu').locator('[role="menu"]');
  const label = page.locator('aui-menu').locator('.label');
  await expect(panel).toHaveAttribute('id', 'account-menu');
  await expect(panel).toHaveAttribute('aria-labelledby', 'account-trigger');
  await expect(panel).not.toHaveAttribute('aria-label', /.+/);
  await expect(label).toHaveCSS('white-space', 'normal');

  const geometry = await label.evaluate((node) => ({
    height: node.getBoundingClientRect().height,
    fontSize: Number.parseFloat(getComputedStyle(node).fontSize),
    overflow: node.scrollWidth > node.clientWidth,
  }));
  expect(geometry.height).toBeGreaterThan(geometry.fontSize * 1.5);
  expect(geometry.overflow).toBe(false);

  await page.locator('aui-menu').evaluate(async (node) => {
    const menu = node as HTMLElement & { open: boolean; updateComplete: Promise<unknown> };
    menu.open = false;
    await menu.updateComplete;
    menu.open = true;
    await menu.updateComplete;
  });
  await expect(panel).toHaveAttribute('id', 'account-menu');
  await expect(panel).toHaveAttribute('aria-labelledby', 'account-trigger');
});
