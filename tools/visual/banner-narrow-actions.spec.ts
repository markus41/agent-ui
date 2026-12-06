import { expect, test } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('banner-narrow-actions');

test('a long Banner action leaves the message readable in a narrow container', async ({ page }) => {
  await page.goto(`${harness.pageUrl}?entry=Banner&theme=light&brand=inherit-host&mode=inline&state=ready`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await page.locator('#app').evaluate(app => {
    const region = document.createElement('section');
    region.style.inlineSize = '266px';
    const instance = document.createElement('aui-banner');
    instance.setAttribute('tone', 'warning');
    instance.setAttribute('message', 'Transcription is unavailable. Continue the brief and capture notes manually.');
    instance.setAttribute('action-label', 'Continue with typed notes');
    instance.setAttribute('dismissible', '');
    region.append(instance);
    app.replaceChildren(region);
  });
  const banner = page.locator('#app aui-banner');
  const message = banner.locator('[part="message"]');
  const action = banner.getByRole('button', { name: 'Continue with typed notes' });
  await expect(message).toBeVisible();
  await expect(action).toBeVisible();
  const textBox = await message.boundingBox();
  const actionBox = await action.boundingBox();
  const hostBox = await banner.boundingBox();
  expect(hostBox?.width).toBe(266);
  expect(textBox?.width).toBeGreaterThan(160);
  expect(actionBox?.y).toBeGreaterThanOrEqual((textBox?.y ?? 0) + (textBox?.height ?? 0));
  expect((actionBox?.x ?? 0) + (actionBox?.width ?? 0)).toBeLessThanOrEqual((hostBox?.x ?? 0) + (hostBox?.width ?? 0));
  await action.focus();
  await expect(action).toBeFocused();
});
