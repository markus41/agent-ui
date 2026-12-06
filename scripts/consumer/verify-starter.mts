import assert from 'node:assert/strict';
import { chromium, expect, type Page } from '@playwright/test';
import type { Select } from '../../packages/core/src/components/select/select.js';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

async function proveInteraction(page: Page) {
  const team = page.getByRole('combobox', { name: 'Team', exact: true });
  const metric = page.locator('aui-stat-tile');
  await expect(team).toHaveValue('operations');
  await expect(metric.getByText('12', { exact: true })).toBeVisible();
  await team.focus();
  await team.press('End');
  await expect(team).toHaveValue('research');
  await expect(metric.getByText('27', { exact: true })).toBeVisible();
  await expect(metric.getByText('Research', { exact: true })).toBeVisible();
}

async function proveTheme(page: Page) {
  const theme = page.getByRole('combobox', { name: 'Theme', exact: true });
  const background = () => page.locator('body').evaluate(body => getComputedStyle(body).backgroundColor);
  await theme.selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const light = await background();
  await theme.selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  assert.notEqual(await background(), light, 'the installed token stylesheet must switch the rendered color');
}

async function proveSelectForm(page: Page) {
  const result = await page.evaluate(async () => {
    const form = document.createElement('form');
    const select = document.querySelector<Select>('aui-select');
    Object.assign(select, {
      options: [{ value: 'finance', label: 'Finance' }, { value: 'operations', label: 'Operations' }],
      value: 'operations',
      label: 'Assigned team',
      placeholder: 'Choose a team',
    });
    select.setAttribute('name', 'team');
    select.setAttribute('required', '');
    form.append(select);
    document.body.append(form);
    const submit = async () => {
      await select.updateComplete;
      return {
        valid: form.checkValidity(),
        values: new FormData(form).getAll('team'),
        displayed: select.shadowRoot.querySelector('select').value,
      };
    };
    const choices = select.options;
    const before = await submit();
    select.options = choices.slice(0, 1);
    const removed = await submit();
    select.options = choices;
    const restored = await submit();
    select.multiple = true;
    select.value = ['finance', 'operations'];
    select.options = [choices[0], { ...choices[1], disabled: true }];
    const partial = await submit();
    return { before, removed, restored, partial };
  });
  const selected = { valid: true, values: ['operations'], displayed: 'operations' };
  assert.deepEqual(result, {
    before: selected,
    removed: { valid: false, values: [], displayed: '' },
    restored: selected,
    partial: { valid: true, values: ['finance'], displayed: 'finance' },
  });
}

export async function verifyStarter(directory: string) {
  const browser = await chromium.launch();
  try {
    for (const width of [1320, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 844 } });
      await page.goto(pathToFileURL(join(directory, 'index.html')).href);
      await proveInteraction(page);
      await proveTheme(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      assert.equal(overflow, false, `the starter must fit at ${width}px`);
      await proveSelectForm(page);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
