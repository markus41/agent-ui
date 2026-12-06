import { expect, test } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('nav-item-icons');
const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';

test.beforeEach(async ({ page }) => {
  await page.goto(`${harness.pageUrl}?entry=NavItem&theme=light&brand=inherit-host&mode=inline&state=ready`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await page.locator('aui-nav-item').evaluate(async (node, iconSvg) => {
    const el = node as HTMLElement & { updateComplete: Promise<unknown> };
    Object.assign(el, { label: 'Projects', icon: 'P', iconSvg, active: true, count: 4, chevron: true });
    const requests: unknown[] = [];
    Object.assign(window, { navIconRequests: requests });
    el.addEventListener('aui-nav-item-activated', (event) => requests.push((event as CustomEvent).detail));
    await el.updateComplete;
  }, ICON);
});

test('rich destination keeps native activation, exact label, count and current state', async ({ page, context }) => {
  const item = page.locator('aui-nav-item');
  const button = page.getByRole('button', { name: 'Projects', exact: true });
  await expect(button).toHaveAccessibleDescription('4');
  await expect(button).toHaveAttribute('aria-current', 'page');
  await expect(item.locator('svg path')).toHaveAttribute('d', /M3 7/);
  await expect(item.locator('svg')).toHaveAttribute('aria-hidden', 'true');
  await expect(item.locator('[part=chevron]')).toBeVisible();
  await button.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await expect(button).toBeFocused();
  await item.evaluate(async (node) => { Object.assign(node, { href: '/projects' }); await (node as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete; });
  const link = page.getByRole('link', { name: 'Projects', exact: true });
  const before = page.url();
  await link.focus();
  await page.keyboard.press('Enter');
  await link.click({ button: 'middle' });
  expect(page.url()).toBe(before);
  expect(context.pages()).toHaveLength(1);
  expect(await page.evaluate(() => (window as unknown as { navIconRequests: unknown[] }).navIconRequests)).toEqual(Array.from({ length: 4 }, () => ({ label: 'Projects' })));
  await item.evaluate(async (node) => { Object.assign(node, { state: 'streaming' }); await (node as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete; });
  await expect(link).toHaveAttribute('aria-busy', 'true');
  await link.click();
  expect(await page.evaluate(() => (window as unknown as { navIconRequests: unknown[] }).navIconRequests.length)).toBe(4);
});

test('SVG fits a narrow rail and retains native focus and forced-color ink', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.locator('aui-nav-item').evaluate(async (node) => {
    Object.assign(node, { level: 'rail' });
    // The shell owns its slotted child's flex growth; constrain the host rail.
    node.parentElement!.style.inlineSize = '68px';
    node.parentElement!.style.margin = '8px';
    await (node as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  });
  const button = page.getByRole('button', { name: 'Projects', exact: true });
  expect((await button.boundingBox())!.width).toBe(68);
  await button.focus();
  expect(await button.evaluate((node) => node.matches(':focus-visible'))).toBe(true);
  expect(await page.locator('aui-nav-item svg').evaluate((node) => node.getBoundingClientRect().width)).toBeLessThanOrEqual(26);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.emulateMedia({ forcedColors: 'active' });
  const ink = await page.locator('aui-nav-item svg').evaluate((node) => ({
    stroke: getComputedStyle(node).stroke,
    background: getComputedStyle(node.closest('button')!).backgroundColor,
  }));
  expect(ink.stroke).not.toBe('none');
  expect(ink.stroke).not.toBe(ink.background);
  await expect(button).toBeFocused();
});

test('executable icon markup never becomes connected content or a network request', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (request) => { if (request.url().includes('example.invalid')) external.push(request.url()); });
  await page.locator('aui-nav-item').evaluate(async (node) => {
    Object.assign(node, { iconSvg: '<svg viewBox="0 0 24 24" onload="window.navIconExecuted=true"><script>window.navIconExecuted=true</script><image href="https://example.invalid/icon.png"/></svg>' });
    await (node as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  });
  await expect(page.locator('aui-nav-item svg')).toHaveCount(0);
  await expect(page.locator('aui-nav-item [part=icon]')).toHaveText('P');
  expect(await page.evaluate(() => (window as unknown as { navIconExecuted?: boolean }).navIconExecuted)).toBeUndefined();
  expect(external).toEqual([]);
});
