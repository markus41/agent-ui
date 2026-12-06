import { expect, test } from '@playwright/test';
import type { TextInput } from '../../packages/core/src/components/text-input/text-input.js';
import { startHarness } from './harness.js';

type EditEvent = { type: string; value: string; reason?: string };
type ProbeWindow = Window & { editEvents: EditEvent[]; accepted: string; submissions: number };
const harness = await startHarness('text-input-commit');

test.beforeEach(async ({ page }) => {
  await page.goto(`${harness.pageUrl}?entry=TextInput&theme=light&brand=inherit-host&mode=inline&state=ready`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await page.locator('aui-text-input').evaluate(async (node) => {
    const element = node as TextInput;
    Object.assign(window, { editEvents: [], accepted: 'Original', submissions: 0 });
    Object.assign(element, { value: 'Original', label: 'Trail name', inputId: 'trail-name', autocomplete: 'off', spellcheck: false });
    for (const type of ['aui-input-changed', 'aui-input-commit-requested', 'aui-input-cancel-requested']) {
      element.addEventListener(type, (event) => (window as unknown as ProbeWindow).editEvents.push({ type, ...(event as CustomEvent).detail }));
    }
    const done = document.createElement('button');
    done.textContent = 'Done';
    document.body.append(done);
    await element.updateComplete;
  });
});

test('live search reports input immediately and native mouse blur reports one commit', async ({ page }) => {
  const input = page.getByRole('textbox', { name: 'Trail name' });
  await input.fill('Draft');
  expect(await page.evaluate(() => (window as unknown as ProbeWindow).editEvents)).toEqual([{ type: 'aui-input-changed', value: 'Draft' }]);
  await page.getByRole('button', { name: 'Done' }).click();
  expect(await page.evaluate(() => (window as unknown as ProbeWindow).editEvents)).toEqual([
    { type: 'aui-input-changed', value: 'Draft' },
    { type: 'aui-input-commit-requested', value: 'Draft', reason: 'change' },
  ]);
  expect(await page.evaluate(() => (window as unknown as ProbeWindow).accepted)).toBe('Original');
});

test('Enter and Escape remain host decisions, suppress trailing blur, and remount from accepted state', async ({ page }) => {
  const input = page.getByRole('textbox', { name: 'Trail name' });
  await input.fill('Unaccepted draft');
  await input.press('Enter');
  await page.getByRole('button', { name: 'Done' }).click();
  expect(await page.evaluate(() => (window as unknown as ProbeWindow).editEvents.filter((event) => event.reason))).toEqual([
    { type: 'aui-input-commit-requested', value: 'Unaccepted draft', reason: 'enter' },
  ]);
  expect(await page.evaluate(() => (window as unknown as ProbeWindow).accepted)).toBe('Original');
  await page.locator('aui-text-input').evaluate((node) => {
    const element = node as TextInput;
    element.addEventListener('aui-input-commit-requested', (event) => {
      const value = (event as CustomEvent<{ value: string }>).detail.value;
      if (value === 'Accepted rename') (window as unknown as ProbeWindow).accepted = value;
      element.value = (window as unknown as ProbeWindow).accepted;
    });
    element.addEventListener('aui-input-cancel-requested', () => { element.value = (window as unknown as ProbeWindow).accepted; });
  });
  await input.fill('Rejected rename');
  await input.press('Enter');
  await expect(input).toHaveValue('Original');
  await input.fill('Accepted rename');
  await input.press('Enter');
  await expect(input).toHaveValue('Accepted rename');
  await input.fill('Cancelled rename');
  await input.press('Escape');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(input).toHaveValue('Accepted rename');
  expect(await page.evaluate(() => (window as unknown as ProbeWindow).editEvents.filter((event) => event.reason === 'change'))).toEqual([]);
  await page.locator('aui-text-input').evaluate(async (node) => {
    const replacement = document.createElement('aui-text-input') as TextInput;
    Object.assign(replacement, { label: 'Trail name', value: (window as unknown as ProbeWindow).accepted });
    node.replaceWith(replacement);
    await replacement.updateComplete;
  });
  await expect(input).toHaveValue('Accepted rename');
});

test('IME keys and repeats do not commit, cancel or implicitly submit a form', async ({ page }) => {
  await page.locator('aui-text-input').evaluate(async (node) => {
    const form = document.createElement('form');
    node.parentElement!.append(form);
    form.append(node);
    form.addEventListener('submit', (event) => { event.preventDefault(); (window as unknown as ProbeWindow).submissions++; });
    await (node as TextInput).updateComplete;
  });
  const input = page.getByRole('textbox', { name: 'Trail name' });
  await input.fill('Composing');
  await input.evaluate((node) => {
    node.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    node.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }));
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229, bubbles: true }));
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true }));
  });
  expect(await page.evaluate(() => (window as unknown as ProbeWindow).editEvents.filter((event) => event.reason))).toEqual([]);
  await input.press('Enter');
  expect(await page.evaluate(() => (window as unknown as ProbeWindow).submissions)).toBe(0);
  expect(await page.evaluate(() => (window as unknown as ProbeWindow).editEvents.filter((event) => event.reason))).toEqual([
    { type: 'aui-input-commit-requested', value: 'Composing', reason: 'enter' },
  ]);
});

test('native metadata and dynamic descriptions reach the actual textbox across remount', async ({ page, context }) => {
  const item = page.locator('aui-text-input');
  const input = page.getByRole('textbox', { name: 'Trail name' });
  await item.evaluate(async (node) => {
    const element = node as TextInput;
    element.id = 'outer-id';
    element.describedBy = 'rename-help rename-error';
    const help = document.createElement('p');
    help.id = 'rename-help'; help.textContent = 'Use a recognizable name.';
    document.body.append(help);
    await element.updateComplete;
  });
  await expect(input).toHaveAttribute('id', 'trail-name');
  await expect(item).toHaveAttribute('id', 'outer-id');
  await expect(input).toHaveAttribute('autocomplete', 'off');
  expect(await input.evaluate((node: HTMLInputElement) => node.spellcheck)).toBe(false);
  // Playwright's DOM matcher does not follow ARIA element reflection. Read the
  // browser's accessibility tree, which is what assistive technology receives.
  const ax = await context.newCDPSession(page);
  const description = async () => (await ax.send('Accessibility.getFullAXTree')).nodes
    .find((node) => node.role?.value === 'textbox' && node.name?.value === 'Trail name')?.description?.value;
  expect(await description()).toBe('Use a recognizable name.');
  await page.evaluate(() => {
    const error = document.createElement('p');
    error.id = 'rename-error'; error.textContent = 'That name is taken.';
    document.body.append(error);
  });
  expect(await description()).toBe('Use a recognizable name. That name is taken.');
  await item.evaluate(async (node) => {
    node.remove();
    document.querySelector('#rename-help')!.textContent = 'Choose another name.';
    document.querySelector('#rename-error')!.remove();
    document.body.append(node);
    await (node as TextInput).updateComplete;
  });
  await expect(input).toHaveValue('Original');
  expect(await description()).toBe('Choose another name.');
  await input.focus();
  await expect(input).toBeFocused();
  await item.evaluate(async (node) => { (node as TextInput).describedBy = ''; await (node as TextInput).updateComplete; });
  expect(await description()).toBeUndefined();
  await ax.detach();
});
