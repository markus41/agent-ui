import { expect, test } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('rich-choice-controls');
const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h16M14 6l6 6-6 6"/></svg>';

test('rich Button preserves one native target, spoken disclosure and controlled semantics across remount', async ({ page }) => {
  await page.goto(`${harness.pageUrl}?entry=Button&theme=light&brand=inherit-host&mode=inline&state=ready`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await page.locator('aui-button').evaluate(async (node, iconSvg) => {
    Object.assign(node, {
      label: 'Open report',
      accessibleLabel: 'Open the quarterly report',
      iconSvg,
      iconPlacement: 'end',
      pressed: false,
      expanded: true,
      controls: 'quarterly-report-panel',
      opensInBrowser: true,
    });
    const activations: unknown[] = [];
    Object.assign(window, { buttonActivations: activations });
    node.addEventListener('aui-button-activated', (event) => activations.push((event as CustomEvent).detail));
    await (node as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  }, ICON);

  let button = page.getByRole('button', { name: 'Open the quarterly report', exact: true });
  await expect(button).toHaveAccessibleDescription('Opens in your browser');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(button).toHaveAttribute('aria-controls', 'quarterly-report-panel');
  await expect(page.locator('aui-button svg')).toHaveAttribute('aria-hidden', 'true');
  await button.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await expect(button).toBeFocused();
  expect(await page.evaluate(() => (window as unknown as { buttonActivations: unknown[] }).buttonActivations)).toEqual([
    { label: 'Open report' },
    { label: 'Open report' },
  ]);

  await page.locator('aui-button').evaluate(async (node, iconSvg) => {
    const replacement = document.createElement('aui-button') as HTMLElement & { updateComplete: Promise<unknown> };
    Object.assign(replacement, {
      label: 'Open report',
      accessibleLabel: 'Open the quarterly report',
      iconSvg,
      iconPlacement: 'end',
      pressed: true,
      expanded: false,
      controls: 'quarterly-report-panel',
      opensInBrowser: true,
      state: 'ready',
    });
    replacement.addEventListener('aui-button-activated', (event) =>
      (window as unknown as { buttonActivations: unknown[] }).buttonActivations.push((event as CustomEvent).detail),
    );
    node.replaceWith(replacement);
    await replacement.updateComplete;
  }, ICON);
  button = page.getByRole('button', { name: 'Open the quarterly report', exact: true });
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(button).toBeFocused();
});

test('RadioGroup keeps visual samples inert, named and selected through a narrow host remount', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto(`${harness.pageUrl}?entry=RadioGroup&theme=light&brand=inherit-host&mode=inline&state=ready`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await page.locator('aui-radio-group').evaluate(async (node) => {
    Object.assign(node, {
      name: 'reading-style',
      label: 'Choose a reading style',
      options: [
        { value: 'standard', label: 'Standard', visual: { kind: 'text', text: 'Aa', scale: 'md', font: 'system' } },
        { value: 'large', label: 'Large text', visual: { kind: 'text', text: 'Aa', scale: 'xl', font: 'humanist' } },
        { value: 'ocean', label: 'Deep water', visual: { kind: 'swatch', colors: [
          { red: 13, green: 111, blue: 106 },
          { red: 250, green: 246, blue: 239 },
        ] } },
      ],
      value: 'standard',
      state: 'ready',
    });
    node.parentElement!.style.cssText = 'inline-size:350px; margin:8px; --aui-text-scale:1.6; --aui-font-sans:Georgia,serif';
    Object.assign(window, { savedReadingStyle: 'standard' });
    node.addEventListener('aui-radio-changed', async (event) => {
      const value = (event as CustomEvent<{ value: string }>).detail.value;
      Object.assign(window, { savedReadingStyle: value });
      Object.assign(node, { value });
      await (node as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
    });
    await (node as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  });

  await expect(page.getByRole('radiogroup', { name: 'Choose a reading style' })).toBeVisible();
  const standard = page.getByRole('radio', { name: 'Standard', exact: true });
  const large = page.getByRole('radio', { name: 'Large text', exact: true });
  await standard.focus();
  await page.keyboard.press('ArrowDown');
  await expect(large).toBeChecked();
  await expect(large).toBeFocused();
  expect(await page.evaluate(() => (window as unknown as { savedReadingStyle: string }).savedReadingStyle)).toBe('large');
  expect(await page.locator('aui-radio-group [part=visual]').count()).toBe(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  const computed = await page.locator('aui-radio-group [data-font=system]').evaluate((node) => ({
    family: getComputedStyle(node).fontFamily,
    size: Number.parseFloat(getComputedStyle(node).fontSize),
  }));
  expect(computed.family.toLowerCase()).toContain('georgia');
  expect(computed.size).toBeGreaterThan(16);

  await page.locator('aui-radio-group').evaluate(async (node) => {
    const replacement = document.createElement('aui-radio-group') as HTMLElement & { updateComplete: Promise<unknown> };
    Object.assign(replacement, {
      name: 'reading-style',
      label: 'Choose a reading style',
      options: [
        { value: 'standard', label: 'Standard', visual: { kind: 'text', text: 'Aa', scale: 'md', font: 'system' } },
        { value: 'large', label: 'Large text', visual: { kind: 'text', text: 'Aa', scale: 'xl', font: 'humanist' } },
        { value: 'ocean', label: 'Deep water', visual: { kind: 'swatch', colors: [
          { red: 13, green: 111, blue: 106 },
          { red: 250, green: 246, blue: 239 },
        ] } },
      ],
      value: (window as unknown as { savedReadingStyle: string }).savedReadingStyle,
      state: 'ready',
    });
    node.replaceWith(replacement);
    await replacement.updateComplete;
  });
  await expect(page.getByRole('radio', { name: 'Large text', exact: true })).toBeChecked();
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(page.getByRole('radio', { name: 'Large text', exact: true })).toBeChecked();
  expect(await page.locator('aui-radio-group [part=visual]').first().evaluate((node) => getComputedStyle(node).borderTopColor)).not.toBe('transparent');
});

test('executable rich input cannot connect or fetch', async ({ page }) => {
  const external: string[] = [];
  page.on('request', (request) => { if (request.url().includes('example.invalid')) external.push(request.url()); });
  await page.goto(`${harness.pageUrl}?entry=Button&theme=light&brand=inherit-host&mode=inline&state=ready`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await page.locator('aui-button').evaluate(async (node) => {
    Object.assign(node, {
      label: 'Continue',
      iconSvg: '<svg viewBox="0 0 24 24" onload="window.richChoiceExecuted=true"><script>window.richChoiceExecuted=true</script><image href="https://example.invalid/icon.png"/></svg>',
    });
    await (node as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  });
  await expect(page.locator('aui-button svg')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Continue', exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { richChoiceExecuted?: boolean }).richChoiceExecuted)).toBeUndefined();
  expect(external).toEqual([]);
});
