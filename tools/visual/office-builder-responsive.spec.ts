import { expect, test, type Page } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('office-builder-responsive');
const PAGE_URL = harness.pageUrl;

async function openEntry(page: Page, entry: string, width: number): Promise<void> {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(`${PAGE_URL}?${new URLSearchParams({
    entry,
    theme: 'dark',
    brand: 'inherit-host',
    mode: 'inline',
    state: 'ready',
  })}`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await page.evaluate(() => {
    const shell = (window as unknown as { __VISUAL_SHELL__: HTMLElement }).__VISUAL_SHELL__;
    shell.style.setProperty('inline-size', '100%');
    shell.style.setProperty('max-inline-size', '100%');
    shell.style.setProperty('box-sizing', 'border-box');
  });
}

async function builderLayout(page: Page, tag: string) {
  return page.locator(tag).evaluate((node) => {
    const root = node.shadowRoot!;
    const card = root.querySelector<HTMLElement>('.root')!;
    const live = root.querySelector<HTMLElement>('.live-preview')!;
    const preview = live.firstElementChild as HTMLElement;
    const inspector = root.querySelector<HTMLElement>('.inspector')!;
    return {
      cardWidth: card.getBoundingClientRect().width,
      liveHeight: live.getBoundingClientRect().height,
      previewBottom: preview.getBoundingClientRect().bottom,
      liveBottom: live.getBoundingClientRect().bottom,
      inspectorHeight: inspector.getBoundingClientRect().height,
      overflow: card.scrollWidth - card.clientWidth,
    };
  });
}

for (const width of [320, 1024]) {
  test(`workbook builder keeps a visible live preview at ${width}px`, async ({ page }) => {
    await openEntry(page, 'WorkbookBuilder', width);
    await page.locator('aui-workbook-builder').getByText('Design workbook', { exact: true }).click();

    const layout = await builderLayout(page, 'aui-workbook-builder');
    expect(layout.cardWidth).toBeLessThanOrEqual(width);
    expect(layout.liveHeight).toBeGreaterThanOrEqual(width === 320 ? 88 : 150);
    expect(layout.previewBottom).toBeLessThanOrEqual(layout.liveBottom);
    expect(layout.inspectorHeight).toBeGreaterThan(80);
    expect(layout.overflow).toBeLessThanOrEqual(0);

    const before = await page.locator('aui-workbook-builder').evaluate((node) =>
      node.shadowRoot!.querySelector<HTMLElement>('.live-preview > *')!.getAttribute('style'),
    );
    await page.locator('aui-workbook-builder').evaluate((node) => {
      node.shadowRoot!.querySelector('aui-select[label="Look"]')!.dispatchEvent(new CustomEvent('aui-select-changed', {
        detail: { value: 'modern' }, bubbles: true, composed: true,
      }));
    });
    const after = await page.locator('aui-workbook-builder').evaluate(async (node) => {
      await (node as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
      return node.shadowRoot!.querySelector<HTMLElement>('.live-preview > *')!.getAttribute('style');
    });
    expect(after).not.toBe(before);
  });

  test(`document builder keeps a visible live preview at ${width}px`, async ({ page }) => {
    await openEntry(page, 'DocumentBuilder', width);
    await page.locator('aui-document-builder').getByText('Design Word', { exact: true }).click();

    const layout = await builderLayout(page, 'aui-document-builder');
    expect(layout.cardWidth).toBeLessThanOrEqual(width);
    expect(layout.liveHeight).toBeGreaterThanOrEqual(width === 320 ? 88 : 150);
    expect(layout.previewBottom).toBeLessThanOrEqual(layout.liveBottom);
    expect(layout.inspectorHeight).toBeGreaterThan(80);
    expect(layout.overflow).toBeLessThanOrEqual(0);

    const before = await page.locator('aui-document-builder').evaluate((node) =>
      node.shadowRoot!.querySelector<HTMLElement>('.live-preview .paper')!.getAttribute('style'),
    );
    await page.locator('aui-document-builder').evaluate((node) => {
      node.shadowRoot!.querySelector('aui-select[label="Style"]')!.dispatchEvent(new CustomEvent('aui-select-changed', {
        detail: { value: 'modern' }, bubbles: true, composed: true,
      }));
    });
    const after = await page.locator('aui-document-builder').evaluate(async (node) => {
      await (node as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
      return node.shadowRoot!.querySelector<HTMLElement>('.live-preview .paper')!.getAttribute('style');
    });
    expect(after).not.toBe(before);

    await page.locator('aui-document-builder').getByText('More', { exact: true }).click();
    await page.locator('aui-document-builder').getByText('Document details', { exact: true }).click();
    await page.locator('aui-document-builder').evaluate(async (node) => {
      const element = node as HTMLElement & { updateComplete: Promise<unknown> };
      node.shadowRoot!.querySelector('aui-select[label="Detail"]')!.dispatchEvent(new CustomEvent('aui-select-changed', {
        detail: { value: 'purpose' }, bubbles: true, composed: true,
      }));
      await element.updateComplete;
      const input = node.shadowRoot!.querySelector<HTMLInputElement>('input[aria-label="Purpose"]')!;
      input.value = 'Customer proposal';
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      await element.updateComplete;
    });
    await expect(page.locator('aui-document-builder').locator('.live-preview')).toContainText('Customer proposal');
    expect((await builderLayout(page, 'aui-document-builder')).overflow).toBeLessThanOrEqual(0);

    await page.locator('aui-document-builder').getByText('Edit sections', { exact: true }).click();
    await page.locator('aui-document-builder').evaluate(async (node) => {
      const element = node as HTMLElement & { updateComplete: Promise<unknown> };
      const input = node.shadowRoot!.querySelector<HTMLInputElement>('textarea[aria-label="Paragraph text"]')!;
      input.value = 'Updated section text';
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      await element.updateComplete;
    });
    await expect(page.locator('aui-document-builder').locator('.live-preview')).toContainText('Updated section text');
    const content = await page.locator('aui-document-builder').evaluate((node) => {
      const live = node.shadowRoot!.querySelector<HTMLElement>('.live-preview')!.getBoundingClientRect();
      const pageContent = node.shadowRoot!.querySelector<HTMLElement>('.live-preview .page-content')!;
      const bounds = pageContent.getBoundingClientRect();
      return { visible: getComputedStyle(pageContent).display !== 'none' && bounds.top >= live.top && bounds.bottom <= live.bottom };
    });
    expect(content.visible).toBe(true);
  });
}
