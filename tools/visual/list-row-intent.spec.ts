import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness } from './harness.js';

const here = dirname(fileURLToPath(import.meta.url));
const AXE_SOURCE = readFileSync(join(here, '../../node_modules/axe-core/axe.min.js'), 'utf8');
const harness = await startHarness('list-row-intent');
const PAGE_URL = `${harness.pageUrl}?${new URLSearchParams({
  entry: 'ListRow',
  theme: 'light',
  brand: 'inherit-host',
  mode: 'inline',
  state: 'ready',
})}`;

type IntentDetail = {
  x: number;
  y: number;
  intent: 'menu' | 'rename';
  reason: string;
  pointerX?: number;
  pointerY?: number;
};

async function prepare(page: import('@playwright/test').Page): Promise<void> {
  await page.goto(PAGE_URL);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await page.locator('aui-list-row').evaluate(async (element) => {
    const row = element as HTMLElement & {
      menuItems: unknown[];
      actions: unknown[];
      updateComplete: Promise<boolean>;
    };
    row.menuItems = [{ id: 'rename', label: 'Rename' }];
    row.actions = [{
      id: 'pin',
      label: 'Pin',
      icon: '★',
      ariaLabel: 'Pin Northwind service agreement',
      description: 'Keeps this trail at the top of the list.',
      pressed: false,
    }];
    await row.updateComplete;
    const target = window as typeof window & { __LIST_ROW_INTENTS__?: IntentDetail[] };
    target.__LIST_ROW_INTENTS__ = [];
    row.addEventListener('aui-list-row-menu', (event) => {
      target.__LIST_ROW_INTENTS__?.push((event as CustomEvent<IntentDetail>).detail);
    });
  });
}

test('native keyboard, pointer, and explicit affordance requests stay distinct', async ({ page }) => {
  await prepare(page);
  const row = page.locator('aui-list-row');
  const primary = page.getByRole('button', { name: /Northwind service agreement/ }).first();

  await page.getByRole('button', { name: 'More actions for Northwind service agreement' }).click();
  await primary.focus();
  await page.keyboard.press('F2');
  await row.evaluate((element) => {
    element.shadowRoot?.querySelector('[part="root"]')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true }),
    );
    element.shadowRoot?.querySelector('[part="root"]')?.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: 123,
        clientY: 234,
      }),
    );
  });

  const details = await page.evaluate(() =>
    (window as typeof window & { __LIST_ROW_INTENTS__?: IntentDetail[] }).__LIST_ROW_INTENTS__,
  );
  expect(details?.map(({ intent, reason }) => ({ intent, reason }))).toEqual([
    { intent: 'menu', reason: 'action-affordance' },
    { intent: 'rename', reason: 'f2' },
    { intent: 'menu', reason: 'keyboard-context-menu' },
    { intent: 'menu', reason: 'pointer-context-menu' },
  ]);
  expect(details?.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
  expect(details?.slice(0, 3).every(({ pointerX, pointerY }) => pointerX === undefined && pointerY === undefined)).toBe(true);
  expect(details?.[3]).toMatchObject({ pointerX: 123, pointerY: 234, x: 123, y: 234 });
});

test('rich action ARIA is browser-readable without executable inner content', async ({ page }) => {
  await prepare(page);
  await page.addScriptTag({ content: AXE_SOURCE });

  const action = page.getByRole('button', { name: 'Pin Northwind service agreement' });
  await expect(action).toHaveAttribute('aria-pressed', 'false');
  await expect(action).toHaveAttribute('aria-describedby', 'action-description-0');
  await expect(page.locator('aui-list-row').locator('script, iframe, object')).toHaveCount(0);

  const axeResult = await page.evaluate(async () => {
    const element = document.querySelector('aui-list-row');
    if (!element) throw new Error('list-row fixture did not mount');
    // @ts-expect-error axe is injected into the browser page above.
    return (await axe.run(element, { resultTypes: ['violations'] })) as {
      violations: Array<{ id: string }>;
    };
  });
  expect(axeResult.violations).toEqual([]);
});

test('intent handling survives a native host remount', async ({ page }) => {
  await prepare(page);
  await page.locator('aui-list-row').evaluate(async (oldElement) => {
    const replacement = document.createElement('aui-list-row') as HTMLElement & {
      title: string;
      state: string;
      menuItems: unknown[];
      updateComplete: Promise<boolean>;
    };
    replacement.title = 'Northwind service agreement';
    replacement.state = 'ready';
    replacement.menuItems = [{ id: 'rename', label: 'Rename' }];
    oldElement.replaceWith(replacement);
    await replacement.updateComplete;
    const target = window as typeof window & { __LIST_ROW_INTENTS__?: IntentDetail[] };
    target.__LIST_ROW_INTENTS__ = [];
    replacement.addEventListener('aui-list-row-menu', (event) => {
      target.__LIST_ROW_INTENTS__?.push((event as CustomEvent<IntentDetail>).detail);
    });
  });

  const primary = page.getByRole('button', {
    name: 'Northwind service agreement',
    exact: true,
  });
  await primary.focus();
  await page.keyboard.press('F2');
  expect(
    await page.evaluate(() =>
      (window as typeof window & { __LIST_ROW_INTENTS__?: IntentDetail[] }).__LIST_ROW_INTENTS__,
    ),
  ).toEqual([
    expect.objectContaining({ intent: 'rename', reason: 'f2' }),
  ]);
});
