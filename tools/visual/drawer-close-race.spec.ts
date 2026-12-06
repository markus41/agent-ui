import { expect, test } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('drawer-close-race');

test('a delayed close event cannot leave a reopened Drawer stuck open', async ({ page }) => {
  await page.goto(`${harness.pageUrl}?entry=Drawer&theme=light&brand=inherit-host&mode=inline&state=ready`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  const result = await page.evaluate(async () => {
    const app = document.querySelector('#app');
    if (!app) throw Error('Missing visual fixture');
    const drawer = document.createElement('aui-drawer') as HTMLElement & {
      open: boolean; heading: string; updateComplete: Promise<unknown>;
    };
    drawer.heading = 'Answer request';
    const opener = document.createElement('button');
    opener.textContent = 'Open the drawer';
    app.replaceChildren(opener, drawer);
    await drawer.updateComplete;
    opener.focus();

    drawer.open = true;
    await drawer.updateComplete;
    drawer.open = false;
    await drawer.updateComplete;
    drawer.open = true;
    await drawer.updateComplete;

    const dialog = drawer.shadowRoot?.querySelector('dialog');
    if (!dialog?.open) throw Error('The native dialog did not reopen');
    dialog.dispatchEvent(new Event('close'));

    drawer.open = false;
    await drawer.updateComplete;
    return { closed: !dialog.open, openerFocused: document.activeElement === opener };
  });
  expect(result).toEqual({ closed: true, openerFocused: true });
});
