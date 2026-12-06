import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startHarness } from './harness.js';

const here = dirname(fileURLToPath(import.meta.url));
const AXE_SOURCE = readFileSync(join(here, '../../node_modules/axe-core/axe.min.js'), 'utf8');
const harness = await startHarness('dialog-focus');

async function loadDialogPage(page: Page): Promise<void> {
  await page.goto(
    `${harness.pageUrl}?${new URLSearchParams({
      entry: 'Dialog',
      theme: 'light',
      brand: 'inherit-host',
      mode: 'inline',
      state: 'error',
    })}`,
  );
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await page.evaluate(() => document.querySelector('#app')?.replaceChildren());
}

async function deepActiveId(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    let active: Element | null = document.activeElement;
    while (active instanceof HTMLElement && active.shadowRoot?.activeElement) {
      active = active.shadowRoot.activeElement;
    }
    return active instanceof HTMLElement ? active.id || active.tagName : null;
  });
}

test('initial focus enters the modal and Tab skips background controls until close', async ({
  page,
}) => {
  await loadDialogPage(page);
  await page.evaluate(async () => {
    const app = document.querySelector('#app');
    if (!app) throw new Error('missing app mount');

    const opener = document.createElement('button');
    opener.id = 'opener';
    opener.textContent = 'Open dialog';

    const dialog = document.createElement('aui-dialog') as HTMLElement & {
      open: boolean;
      heading: string;
      updateComplete: Promise<unknown>;
    };
    dialog.heading = 'Keyboard lifecycle';

    const first = document.createElement('button');
    first.id = 'first';
    first.textContent = 'First action';
    const last = document.createElement('button');
    last.id = 'last';
    last.textContent = 'Last action';
    last.slot = 'actions';
    dialog.append(first, last);
    app.append(opener, dialog);
    await dialog.updateComplete;

    opener.focus();
    dialog.open = true;
    await dialog.updateComplete;
  });

  expect(await deepActiveId(page)).toBe('first');
  const tabStops = new Set<string | null>();
  for (let index = 0; index < 6; index += 1) {
    await page.keyboard.press('Tab');
    const active = await deepActiveId(page);
    expect(active).not.toBe('opener');
    tabStops.add(active);
  }
  expect(tabStops.has('first')).toBe(true);
  expect(tabStops.has('last')).toBe(true);

  await page.evaluate(async () => {
    const dialog = document.querySelector('aui-dialog') as HTMLElement & {
      open: boolean;
      updateComplete: Promise<unknown>;
    };
    dialog.open = false;
    await dialog.updateComplete;
  });
  expect(await deepActiveId(page)).toBe('opener');
});

test('nested close and open-dialog disconnect both restore the invoking control', async ({ page }) => {
  await loadDialogPage(page);
  await page.evaluate(async () => {
    const app = document.querySelector('#app');
    if (!app) throw new Error('missing app mount');

    const opener = document.createElement('button');
    opener.id = 'outer-opener';
    opener.textContent = 'Open outer dialog';

    const outer = document.createElement('aui-dialog') as HTMLElement & {
      open: boolean;
      heading: string;
      updateComplete: Promise<unknown>;
    };
    outer.id = 'outer';
    outer.heading = 'Outer dialog';
    const outerAction = document.createElement('button');
    outerAction.id = 'outer-action';
    outerAction.textContent = 'Open nested dialog';
    outer.append(outerAction);
    app.append(opener, outer);
    await outer.updateComplete;

    opener.focus();
    outer.open = true;
    await outer.updateComplete;
    outerAction.focus();

    const inner = document.createElement('aui-dialog') as HTMLElement & {
      open: boolean;
      heading: string;
      updateComplete: Promise<unknown>;
    };
    inner.id = 'inner';
    inner.heading = 'Inner dialog';
    const innerAction = document.createElement('button');
    innerAction.id = 'inner-action';
    innerAction.textContent = 'Nested action';
    inner.append(innerAction);
    outer.append(inner);
    await inner.updateComplete;

    inner.open = true;
    await inner.updateComplete;
  });

  expect(await deepActiveId(page)).toBe('inner-action');
  await page.evaluate(async () => {
    const inner = document.querySelector('#inner') as HTMLElement & {
      open: boolean;
      updateComplete: Promise<unknown>;
    };
    inner.open = false;
    await inner.updateComplete;
  });
  expect(await deepActiveId(page)).toBe('outer-action');

  await page.evaluate(async () => {
    const inner = document.querySelector('#inner') as HTMLElement & {
      open: boolean;
      updateComplete: Promise<unknown>;
    };
    const outerAction = document.querySelector('#outer-action') as HTMLElement;
    outerAction.focus();
    inner.open = true;
    await inner.updateComplete;
    inner.remove();
    await new Promise<void>((resolve) => queueMicrotask(resolve));
  });
  expect(await deepActiveId(page)).toBe('outer-action');

  await page.evaluate(async () => {
    const outer = document.querySelector('#outer') as HTMLElement & {
      open: boolean;
      updateComplete: Promise<unknown>;
    };
    outer.open = false;
    await outer.updateComplete;
  });
  expect(await deepActiveId(page)).toBe('outer-opener');
});

test('an open dialog with projected keyboard controls is axe-clean', async ({ page }) => {
  await loadDialogPage(page);
  await page.evaluate(async () => {
    const app = document.querySelector('#app');
    if (!app) throw new Error('missing app mount');

    const dialog = document.createElement('aui-dialog') as HTMLElement & {
      open: boolean;
      heading: string;
      description: string;
      updateComplete: Promise<unknown>;
    };
    dialog.heading = 'Accessible dialog';
    dialog.description = 'Choose the next step.';
    const action = document.createElement('button');
    action.textContent = 'Continue';
    action.slot = 'actions';
    dialog.append(action);
    app.append(dialog);
    await dialog.updateComplete;
    dialog.open = true;
    await dialog.updateComplete;
  });
  await page.addScriptTag({ content: AXE_SOURCE });

  const result = await page.evaluate(async () => {
    const host = document.querySelector('aui-dialog');
    const dialog = host?.shadowRoot?.querySelector('dialog');
    if (!dialog) throw new Error('native dialog did not render');
    // @ts-expect-error -- axe is injected into this browser page above.
    return axe.run(dialog, {
      rules: {
        'color-contrast': { enabled: false },
        'target-size': { enabled: false },
      },
      resultTypes: ['violations'],
    });
  });

  expect(result.testEngine.version).toBeTruthy();
  expect(result.violations).toEqual([]);
});
