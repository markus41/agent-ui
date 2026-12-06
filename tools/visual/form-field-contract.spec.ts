import { expect, test, type Page } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('form-field-contract');

async function openBlankPage(page: Page): Promise<void> {
  await page.goto(`${harness.pageUrl}?${new URLSearchParams({
    entry: 'Field',
    theme: 'light',
    brand: 'inherit-host',
    mode: 'inline',
    state: 'ready',
  })}`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await page.evaluate(() => document.querySelector('#app')?.replaceChildren());
}

async function deepActiveTag(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    let active: Element | null = document.activeElement;
    while (active instanceof HTMLElement && active.shadowRoot?.activeElement) {
      active = active.shadowRoot.activeElement;
    }
    return active?.tagName ?? null;
  });
}

test('field label and wrapper focus reach the projected native control after mount and remount', async ({ page }) => {
  await openBlankPage(page);
  const mount = () => page.evaluate(async () => {
    const app = document.querySelector('#app');
    if (!app) throw new Error('missing app mount');
    const field = document.createElement('aui-field') as HTMLElement & {
      label: string;
      updateComplete: Promise<unknown>;
    };
    field.label = 'Project name';
    const input = document.createElement('aui-text-input') as HTMLElement & {
      label: string;
      updateComplete: Promise<unknown>;
    };
    input.label = 'Project name';
    field.append(input);
    app.replaceChildren(field);
    await Promise.all([field.updateComplete, input.updateComplete]);
  });

  await mount();
  await page.locator('aui-field').locator('.label').click();
  expect(await deepActiveTag(page)).toBe('INPUT');

  await mount();
  await page.locator('aui-field').evaluate((node) => (node as HTMLElement).focus());
  expect(await deepActiveTag(page)).toBe('INPUT');

  await mount();
  await page.locator('body').press('Tab');
  expect(await deepActiveTag(page)).toBe('INPUT');

  await page.locator('aui-text-input').evaluate((node) => (node as HTMLElement).focus());
  expect(await deepActiveTag(page)).toBe('INPUT');
});

test('textarea zero is explicitly unlimited while positive limits remain controlled and validatable', async ({ page }) => {
  await openBlankPage(page);
  const result = await page.evaluate(async () => {
    const app = document.querySelector('#app');
    if (!app) throw new Error('missing app mount');
    const form = document.createElement('form');
    const textarea = document.createElement('aui-textarea') as HTMLElement & {
      label: string;
      name: string;
      value: string;
      maxlength: number;
      updateComplete: Promise<unknown>;
    };
    const value = 'x'.repeat(100_001);
    Object.assign(textarea, { label: 'Project description', name: 'description', value, maxlength: 0 });
    form.append(textarea);
    app.append(form);
    await textarea.updateComplete;
    const control = textarea.shadowRoot?.querySelector('textarea');
    if (!control) throw new Error('missing native textarea');
    let requested = '';
    textarea.addEventListener('aui-textarea-input-requested', (event) => {
      requested = (event as CustomEvent<{ value: string }>).detail.value;
    });
    control.value = `${value}y`;
    control.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    const rejectedValue = control.value;
    textarea.value = requested;
    await textarea.updateComplete;
    const acceptedLength = control.value.length;
    const unlimited = {
      hasNativeLimit: control.hasAttribute('maxlength'),
      requestedLength: requested.length,
      rejectedLength: rejectedValue.length,
      acceptedLength,
      valid: form.checkValidity(),
    };

    textarea.maxlength = 5;
    textarea.value = '123456';
    await textarea.updateComplete;
    const boundedValidity = form.checkValidity();
    control.value = '123456789';
    control.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    const boundedRequestLength = requested.length;
    return { unlimited, boundedValidity, boundedRequestLength };
  });

  expect(result).toEqual({
    unlimited: {
      hasNativeLimit: false,
      requestedLength: 100_002,
      rejectedLength: 100_001,
      acceptedLength: 100_002,
      valid: true,
    },
    boundedValidity: false,
    boundedRequestLength: 5,
  });
});
