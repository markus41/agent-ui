import { test, expect, type Page } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('forced-colors');
const PAGE_URL = harness.pageUrl;

async function openEntry(
  page: Page,
  entry: string,
  brand: 'brand-forward' | 'inherit-host' = 'brand-forward',
): Promise<void> {
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await page.goto(
    `${PAGE_URL}?${new URLSearchParams({
      entry,
      theme: 'light',
      brand,
      mode: 'inline',
      state: 'ready',
    })}`,
  );
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await expect.poll(() => page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
}

test('TextInput keeps its invalid edge and focus indicator in forced colors', async ({ page }) => {
  await openEntry(page, 'TextInput', 'inherit-host');

  const input = page.getByRole('textbox', { name: 'Work email' });
  const textInput = page.locator('aui-text-input');
  const validEdge = await textInput.evaluate((element) => {
    const style = getComputedStyle(element.shadowRoot!.querySelector('.root')!);
    return {
      color: style.borderTopColor,
      width: Number.parseFloat(style.borderTopWidth),
    };
  });

  await page.keyboard.press('Tab');
  await input.fill('not-an-email');
  await textInput.evaluate(async (element) => {
    (element as HTMLElement & { invalid: boolean }).invalid = true;
    await (element as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  });
  await expect(input).toHaveAttribute('aria-invalid', 'true');

  const indicator = await textInput.evaluate((element) => {
    const root = element.shadowRoot!.querySelector<HTMLElement>('.root')!;
    const control = element.shadowRoot!.querySelector<HTMLInputElement>('.input')!;
    const style = getComputedStyle(root);
    return {
      focused: control.matches(':focus-visible'),
      borderColor: style.borderTopColor,
      borderWidth: Number.parseFloat(style.borderTopWidth),
      outlineStyle: style.outlineStyle,
      outlineWidth: Number.parseFloat(style.outlineWidth),
    };
  });

  expect(indicator.focused).toBe(true);
  expect(indicator.outlineStyle).toBe('solid');
  expect(indicator.outlineWidth).toBeGreaterThanOrEqual(2);
  expect(indicator.borderColor).toBe(validEdge.color);
  expect(indicator.borderWidth).toBeGreaterThan(validEdge.width);
});

test('UnreadDot retains visible bare and numbered system-colour shapes', async ({ page }) => {
  await openEntry(page, 'UnreadDot');
  const host = page.locator('aui-unread-dot');

  async function readDot() {
    return host.evaluate((element) => {
      const root = element.shadowRoot!.querySelector<HTMLElement>('.root')!;
      const style = getComputedStyle(root);
      const bounds = root.getBoundingClientRect();
      return {
        text: root.textContent?.trim(),
        bare: root.hasAttribute('data-bare'),
        forcedColorAdjust: style.forcedColorAdjust,
        background: style.backgroundColor,
        borderColor: style.borderColor,
        borderStyle: style.borderStyle,
        borderWidth: Number.parseFloat(style.borderWidth),
        width: bounds.width,
        height: bounds.height,
      };
    });
  }

  const numbered = await readDot();
  expect(numbered.text).toBe('3');
  expect(numbered.bare).toBe(false);
  expect(numbered.forcedColorAdjust).toBe('none');
  expect(numbered.borderStyle).toBe('solid');
  expect(numbered.borderWidth).toBeGreaterThan(0);
  expect(numbered.borderColor).not.toBe(numbered.background);

  await host.evaluate(async (element) => {
    const dot = element as HTMLElement & { count: number | null; updateComplete: Promise<boolean> };
    dot.count = null;
    await dot.updateComplete;
  });
  const bare = await readDot();
  expect(bare.text).toBe('');
  expect(bare.bare).toBe(true);
  expect(bare.borderStyle).toBe('solid');
  expect(bare.borderWidth).toBeGreaterThan(0);
  expect(bare.borderColor).not.toBe(bare.background);
  expect(bare.width).toBeGreaterThan(0);
  expect(bare.height).toBeGreaterThan(0);
});

test('Progress retains track, value extent and indeterminate system-colour hatch', async ({ page }) => {
  await openEntry(page, 'Progress');
  const host = page.locator('aui-progress');

  async function readBar() {
    return host.evaluate((element) => {
      const track = element.shadowRoot!.querySelector<HTMLElement>('.track')!;
      const indicator = element.shadowRoot!.querySelector<HTMLElement>('.indicator')!;
      const trackStyle = getComputedStyle(track);
      const indicatorStyle = getComputedStyle(indicator);
      return {
        trackWidth: track.getBoundingClientRect().width,
        indicatorWidth: indicator.getBoundingClientRect().width,
        trackBorderWidth: Number.parseFloat(trackStyle.borderWidth),
        trackBorderStyle: trackStyle.borderStyle,
        trackBorderColor: trackStyle.borderColor,
        trackBackground: trackStyle.backgroundColor,
        indicatorBackground: indicatorStyle.backgroundColor,
        indicatorBackgroundImage: indicatorStyle.backgroundImage,
        indicatorForcedColorAdjust: indicatorStyle.forcedColorAdjust,
      };
    });
  }

  const determinate = await readBar();
  expect(determinate.trackBorderWidth).toBeGreaterThan(0);
  expect(determinate.trackBorderStyle).toBe('solid');
  expect(determinate.trackBorderColor).not.toBe(determinate.trackBackground);
  expect(determinate.indicatorForcedColorAdjust).toBe('none');
  expect(determinate.indicatorBackground).not.toBe(determinate.trackBackground);
  expect(determinate.indicatorBackgroundImage).toBe('none');
  expect(determinate.indicatorWidth).toBeGreaterThan(0);
  expect(determinate.indicatorWidth).toBeLessThan(determinate.trackWidth);

  await host.evaluate(async (element) => {
    const progress = element as HTMLElement & { value: number | null; updateComplete: Promise<boolean> };
    progress.value = null;
    await progress.updateComplete;
  });
  const indeterminate = await readBar();
  expect(indeterminate.indicatorForcedColorAdjust).toBe('none');
  expect(indeterminate.indicatorBackground).not.toBe(determinate.indicatorBackground);
  expect(indeterminate.indicatorBackgroundImage).toContain('repeating-linear-gradient');
  expect(indeterminate.indicatorWidth).toBeGreaterThanOrEqual(
    indeterminate.trackWidth - 2 * indeterminate.trackBorderWidth,
  );
  expect(indeterminate.indicatorWidth).toBeLessThanOrEqual(indeterminate.trackWidth);
});
