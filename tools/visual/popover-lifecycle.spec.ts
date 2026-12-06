import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness } from './harness.js';

const here = dirname(fileURLToPath(import.meta.url));
const AXE_SOURCE = readFileSync(join(here, '../../node_modules/axe-core/axe.min.js'), 'utf8');
const harness = await startHarness('popover-lifecycle');

test('an accessible open popover restores its opener when disconnected', async ({ page }) => {
  await page.goto(
    `${harness.pageUrl}?${new URLSearchParams({
      entry: 'Popover',
      theme: 'light',
      brand: 'inherit-host',
      mode: 'inline',
      state: 'ready',
    })}`,
  );
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await page.addScriptTag({ content: AXE_SOURCE });

  const popover = page.locator('aui-popover');
  await popover.evaluate(async (element) => {
    const opener = document.createElement('button');
    opener.id = 'popover-opener';
    opener.textContent = 'Open filters';
    element.before(opener);

    const controlled = element as HTMLElement & {
      open: boolean;
      updateComplete: Promise<boolean>;
    };
    controlled.open = false;
    await controlled.updateComplete;
    opener.focus();
    controlled.open = true;
    await controlled.updateComplete;
  });

  await expect
    .poll(() => popover.evaluate((element) => element.shadowRoot?.activeElement?.getAttribute('part')))
    .toBe('panel');

  const axeResult = await page.evaluate(async () => {
    const element = document.querySelector('aui-popover');
    if (!element) throw new Error('popover lifecycle fixture did not mount');
    // @ts-expect-error axe is injected into the browser page above.
    return (await axe.run(element, { resultTypes: ['violations'] })) as {
      violations: Array<{ id: string }>;
      testEngine: { version: string };
    };
  });
  expect(axeResult.testEngine.version).toBeTruthy();
  expect(axeResult.violations).toEqual([]);

  await popover.evaluate((element) => element.remove());
  await expect(page.locator('#popover-opener')).toBeFocused();
});
