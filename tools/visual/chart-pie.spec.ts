import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { startHarness } from './harness.js';

const harness = await startHarness('chart-pie');
const axe = readFileSync(new URL('../../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');

for (const theme of ['light', 'dark']) {
  test(`native pie contract ${theme}`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${harness.pageUrl}?entry=Chart&theme=${theme}&brand=inherit-host&mode=inline&state=ready`);
    await page.waitForFunction(() => document.body.dataset.ready === 'true');
    const chart = page.locator('aui-chart');
    await chart.evaluate(async element => {
      const el = element as HTMLElement & { updateComplete: Promise<unknown> };
      Object.assign(el, { kind: 'pie', label: 'Distribution', note: '', categories: ['North', 'South', 'West'],
        series: [{ name: 'Orders', values: [50, 30, 20] }], referenceLines: [] });
      el.addEventListener('aui-chart-selection-requested', event => {
        element.setAttribute('data-selected', JSON.stringify((event as CustomEvent).detail));
      });
      await el.updateComplete;
    });
    await expect(chart.locator('.pie-slice')).toHaveCount(3);
    await expect(chart.locator('.bar-mark')).toHaveCount(0);
    await chart.locator('.pie-slice').first().focus();
    await page.keyboard.press('Enter');
    await expect(chart).toHaveAttribute('data-selected', /"category":"North"/);
    const overflow = await chart.evaluate(el => el.scrollWidth > el.clientWidth + 1);
    expect(overflow).toBe(false);
    await page.addScriptTag({ content: axe });
    const violations = await page.evaluate(async () => {
      const runtime = window as unknown as { axe: { run: (context: unknown, options: unknown) => Promise<{ violations: unknown[] }> } };
      return (await runtime.axe.run(document.querySelector('aui-chart'), {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] },
      })).violations;
    });
    expect(violations).toEqual([]);
    await chart.screenshot({ path: info.outputPath(`pie-${theme}.png`) });
  });
}
