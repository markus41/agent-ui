import { expect, test } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('prompt-composer-contract');

test.beforeEach(async ({ page }) => {
  await page.goto(`${harness.pageUrl}?entry=PromptComposer&theme=light&brand=inherit-host&mode=inline&state=ready`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await page.locator('aui-prompt-composer').evaluate(async (node) => {
    const composer = node as HTMLElement & {
      value: string;
      label: string;
      textareaTestId: string;
      sendTestId: string;
      updateComplete: Promise<unknown>;
    };
    Object.assign(composer, {
      value: 'Ship the reviewed change',
      label: 'Message',
      textareaTestId: 'chat-composer-input',
      sendTestId: 'chat-composer-send',
    });
    const attachment = document.createElement('span');
    attachment.slot = 'attachments';
    attachment.textContent = 'very-long-reviewed-release-notes-document.pdf';
    const glyph = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    glyph.setAttribute('slot', 'send-glyph');
    glyph.setAttribute('viewBox', '0 0 16 16');
    glyph.innerHTML = '<path d="M2 8 14 2l-4 12-2-5-6-1Z"></path>';
    composer.append(attachment, glyph);
    const submitted: unknown[] = [];
    composer.addEventListener('aui-composer-submitted', (event) => {
      submitted.push((event as CustomEvent).detail);
    });
    Object.assign(window, { promptComposerSubmitted: submitted });
    await composer.updateComplete;
  });
});

test('selectors reach native controls and survive keyboard submission and remount', async ({ page }) => {
  const composer = page.locator('aui-prompt-composer');
  const field = page.getByTestId('chat-composer-input');
  const send = page.getByTestId('chat-composer-send');
  await expect(field).toHaveRole('textbox');
  await expect(send).toHaveRole('button');
  await expect(composer).not.toHaveAttribute('textarea-test-id');
  await expect(composer).not.toHaveAttribute('send-test-id');
  await field.focus();
  await page.keyboard.press('Enter');
  await expect(field).toHaveValue('');
  expect(await page.evaluate(() => (window as unknown as { promptComposerSubmitted: unknown[] }).promptComposerSubmitted))
    .toEqual([{ value: 'Ship the reviewed change' }]);

  await composer.evaluate(async (node) => {
    const element = node as HTMLElement & { state: string; value: string; updateComplete: Promise<unknown> };
    element.state = 'offline';
    await element.updateComplete;
    element.state = 'ready';
    element.value = 'Send after remount';
    await element.updateComplete;
  });
  await expect(page.getByTestId('chat-composer-input')).toHaveValue('Send after remount');
  await page.getByTestId('chat-composer-send').click();
  expect(await page.evaluate(() => (window as unknown as { promptComposerSubmitted: unknown[] }).promptComposerSubmitted))
    .toEqual([{ value: 'Ship the reviewed change' }, { value: 'Send after remount' }]);
});

test('attachment and glyph slots stay accessible and bounded in a narrow host', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 600 });
  const composer = page.locator('aui-prompt-composer');
  await composer.evaluate(async (node) => {
    node.parentElement!.style.inlineSize = '320px';
    await (node as HTMLElement & { updateComplete: Promise<unknown> }).updateComplete;
  });
  const group = page.getByRole('group', { name: 'Attachments' });
  await expect(group).toBeVisible();
  await expect(composer.locator('[data-visual-harness-content]')).toHaveCount(0);
  await expect(composer.locator('[slot="attachments"]').filter({ hasText: 'very-long-reviewed' }))
    .toHaveText('very-long-reviewed-release-notes-document.pdf');
  const send = page.getByTestId('chat-composer-send');
  await expect(send).toHaveAccessibleName('Send');
  await expect(composer.locator('[part="send-glyph"]')).toHaveAttribute('aria-hidden', 'true');
  await expect(composer.locator('[part="send-glyph"]')).toHaveAttribute('inert', '');
  expect(await composer.locator('svg').evaluate((node) => node.getBoundingClientRect().width)).toBeLessThanOrEqual(16);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await send.focus();
  await expect(send).toBeFocused();
});

test('executable selector text remains inert and never becomes markup', async ({ page }) => {
  await page.locator('aui-prompt-composer').evaluate(async (node) => {
    const composer = node as HTMLElement & {
      textareaTestId: string;
      sendTestId: string;
      updateComplete: Promise<unknown>;
    };
    composer.textareaTestId = 'input" onfocus="window.promptComposerExecuted=true';
    composer.sendTestId = '<img src=x onerror=window.promptComposerExecuted=true>';
    await composer.updateComplete;
  });
  await expect(page.locator('aui-prompt-composer [data-testid]')).toHaveCount(0);
  await expect(page.locator('aui-prompt-composer img')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { promptComposerExecuted?: boolean }).promptComposerExecuted))
    .toBeUndefined();
});
