import { test, expect, type Page } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('dialog-public-contract');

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
    return active instanceof HTMLElement ? active.id || active.className || active.tagName : null;
  });
}

test('anchored dialog links its trigger, stays nonmodal, and restores focus after outside dismissal', async ({ page }) => {
  await loadDialogPage(page);
  await page.evaluate(async () => {
    const app = document.querySelector('#app');
    if (!app) throw new Error('missing app mount');
    const wrap = document.createElement('div');
    wrap.style.margin = '160px';
    const trigger = document.createElement('button');
    trigger.id = 'account-trigger';
    trigger.textContent = 'Account';
    trigger.setAttribute('aria-controls', 'account-panel');
    trigger.setAttribute('aria-expanded', 'false');
    const dialog = document.createElement('aui-dialog') as HTMLElement & {
      open: boolean;
      heading: string;
      variant: string;
      placement: string;
      panelId: string;
      labelledBy: string;
      dismissible: boolean;
      updateComplete: Promise<unknown>;
    };
    dialog.heading = 'Account settings';
    dialog.variant = 'anchored';
    dialog.placement = 'bottom';
    dialog.panelId = 'account-panel';
    dialog.labelledBy = 'account-trigger';
    dialog.dismissible = true;
    const action = document.createElement('button');
    action.id = 'account-action';
    action.textContent = 'Manage account';
    dialog.append(action);
    dialog.addEventListener('aui-dialog-dismissed', async (event) => {
      (window as Window & { dismissal?: unknown }).dismissal = (event as CustomEvent).detail;
      dialog.open = false;
      trigger.setAttribute('aria-expanded', 'false');
      await dialog.updateComplete;
    });
    trigger.addEventListener('click', async () => {
      dialog.open = true;
      trigger.setAttribute('aria-expanded', 'true');
      await dialog.updateComplete;
    });
    wrap.append(trigger, dialog);
    app.append(wrap);
    await dialog.updateComplete;
  });

  await page.locator('#account-trigger').click();
  const contract = await page.locator('aui-dialog').evaluate((host) => {
    const panel = host.shadowRoot?.querySelector<HTMLElement>('[role="dialog"]');
    const trigger = document.querySelector<HTMLElement>('#account-trigger');
    if (!panel || !trigger) throw new Error('missing trigger or panel');
    const panelBox = panel.getBoundingClientRect();
    const triggerBox = trigger.getBoundingClientRect();
    return {
      id: panel.id,
      labelledBy: panel.getAttribute('aria-labelledby'),
      modal: panel.getAttribute('aria-modal'),
      panelTop: panelBox.top,
      triggerBottom: triggerBox.bottom,
    };
  });
  expect(contract.id).toBe('account-panel');
  expect(contract.labelledBy).toBe('account-trigger');
  expect(contract.modal).toBe('false');
  expect(contract.panelTop).toBeGreaterThanOrEqual(contract.triggerBottom - 2);
  expect(await deepActiveId(page)).toBe('account-panel');

  await page.locator('aui-dialog').locator('.catcher').click({ position: { x: 2, y: 2 } });
  expect(await page.evaluate(() => (window as Window & { dismissal?: unknown }).dismissal)).toEqual({ reason: 'outside' });
  expect(await deepActiveId(page)).toBe('account-trigger');
  await expect(page.locator('#account-trigger')).toHaveAttribute('aria-expanded', 'false');
});

test('alertdialog uses requested safe focus, contains focus, and remains distinct after remount', async ({ page }) => {
  await loadDialogPage(page);
  await page.evaluate(async () => {
    const app = document.querySelector('#app');
    if (!app) throw new Error('missing app mount');
    const opener = document.createElement('button');
    opener.id = 'delete-opener';
    opener.textContent = 'Delete';
    const outside = document.createElement('button');
    outside.id = 'outside';
    outside.textContent = 'Outside';
    const dialog = document.createElement('aui-dialog') as HTMLElement & {
      open: boolean;
      heading: string;
      description: string;
      variant: string;
      panelId: string;
      initialFocusId: string;
      updateComplete: Promise<unknown>;
    };
    dialog.heading = 'Delete this project?';
    dialog.description = 'This action cannot be undone.';
    dialog.variant = 'alert';
    dialog.panelId = 'delete-panel';
    dialog.initialFocusId = 'keep-project';
    const destructive = document.createElement('button');
    destructive.id = 'delete-project';
    destructive.textContent = 'Delete project';
    destructive.slot = 'actions';
    const safe = document.createElement('button');
    safe.id = 'keep-project';
    safe.textContent = 'Keep project';
    safe.slot = 'actions';
    dialog.append(destructive, safe);
    app.append(opener, dialog, outside);
    await dialog.updateComplete;
    opener.focus();
    dialog.open = true;
    await dialog.updateComplete;
  });

  const alertContract = await page.locator('aui-dialog').evaluate((host) => {
    const panel = host.shadowRoot?.querySelector<HTMLElement>('[role="alertdialog"]');
    return {
      id: panel?.id,
      role: panel?.getAttribute('role'),
      labelledBy: panel?.getAttribute('aria-labelledby'),
      describedBy: panel?.getAttribute('aria-describedby'),
    };
  });
  expect(alertContract).toEqual({
    id: 'delete-panel',
    role: 'alertdialog',
    labelledBy: 'dialog-heading',
    describedBy: 'dialog-description',
  });
  expect(await deepActiveId(page)).toBe('keep-project');

  for (let index = 0; index < 5; index += 1) {
    await page.keyboard.press('Tab');
    expect(await deepActiveId(page)).not.toBe('outside');
  }

  await page.evaluate(async () => {
    const old = document.querySelector('aui-dialog') as HTMLElement & { open: boolean };
    old.remove();
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    (window as Window & { restoredAfterRemoval?: string }).restoredAfterRemoval =
      (document.activeElement as HTMLElement | null)?.id ?? '';
    const replacement = document.createElement('aui-dialog') as HTMLElement & {
      open: boolean;
      heading: string;
      variant: string;
      updateComplete: Promise<unknown>;
    };
    replacement.heading = 'Ordinary task';
    replacement.variant = 'modal';
    document.querySelector('#app')?.append(replacement);
    await replacement.updateComplete;
    replacement.open = true;
    await replacement.updateComplete;
  });
  expect(await page.evaluate(() => (window as Window & { restoredAfterRemoval?: string }).restoredAfterRemoval)).toBe('delete-opener');
  await expect(page.locator('aui-dialog').locator('[role="dialog"]')).toHaveCount(1);
  await expect(page.locator('aui-dialog').locator('[role="alertdialog"]')).toHaveCount(0);
});
