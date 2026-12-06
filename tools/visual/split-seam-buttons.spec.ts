import { expect, test, type Locator, type Page } from '@playwright/test';
import { startHarness } from './harness.js';

// The split seam's minus/plus buttons are its no-drag resize path. A mouse-led
// layout shows them only while the seam is pointed at or focused; a layout whose
// primary pointer cannot hover keeps them showing.
const { pageUrl } = await startHarness('split-seam-buttons');
const splitShellPage = `${pageUrl}?entry=SplitShell&theme=light&brand=inherit-host&mode=inline&state=ready`;

async function openSplit(page: Page): Promise<{ seam: Locator; buttons: Locator }> {
  await page.goto(splitShellPage);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  const handle = page.locator('aui-split-shell aui-resize-handle');
  return { seam: handle.locator('[role="separator"]'), buttons: handle.locator('.step-controls') };
}

test('a mouse layout reveals the seam buttons on point or focus only', async ({ page }) => {
  const { seam, buttons } = await openSplit(page);
  const parkPointer = () => page.mouse.move(0, 0);

  await parkPointer();
  await expect(buttons).toBeHidden();

  // The buttons appear over the seam as the pointer arrives; force skips the
  // actionability retry that would otherwise read them as an interception.
  await seam.hover({ force: true });
  await expect(buttons).toBeVisible();

  await parkPointer();
  await expect(buttons).toBeHidden();

  await seam.focus();
  await expect(buttons).toBeVisible();
});

test('a touch layout keeps the seam buttons and widens the split', async ({ browser }) => {
  const touch = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 1280, height: 800 } });
  try {
    const page = await touch.newPage();
    const { buttons } = await openSplit(page);
    expect(await page.evaluate(() => matchMedia('(hover: hover)').matches)).toBe(false);
    await expect(buttons).toBeVisible();

    const reported = page.evaluate(
      () =>
        new Promise<number>((settle) => {
          document
            .querySelector('aui-split-shell')
            ?.addEventListener('aui-split-shell-resized', (event) => settle((event as CustomEvent<{ width: number }>).detail.width), {
              once: true,
            });
        }),
    );
    await buttons.getByRole('button').last().tap();
    expect(await reported).toBe(284);
  } finally {
    await touch.close();
  }
});
