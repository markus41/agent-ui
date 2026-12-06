import { expect, test, type Page } from '@playwright/test';
import { startHarness } from './harness.js';

const harness = await startHarness('bounded-components');
const PAGE_URL = harness.pageUrl;

type LitElement = HTMLElement & {
  updateComplete: Promise<unknown>;
  [key: string]: unknown;
};

async function openEntry(page: Page, entry: string): Promise<void> {
  await page.goto(`${PAGE_URL}?${new URLSearchParams({
    entry,
    theme: 'dark',
    brand: 'inherit-host',
    mode: 'inline',
    state: 'ready',
  })}`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
}

async function setProps(page: Page, tag: string, props: Record<string, unknown>): Promise<void> {
  await page.locator(tag).evaluate(async (node, nextProps) => {
    const element = node as LitElement;
    Object.assign(element, nextProps);
    await element.updateComplete;
  }, props);
}

async function shadowCount(page: Page, tag: string, selector: string): Promise<number> {
  return page.locator(tag).evaluate(
    (node, queried) => node.shadowRoot?.querySelectorAll(queried).length ?? 0,
    selector,
  );
}

async function shadowText(page: Page, tag: string, selector: string): Promise<string> {
  return page.locator(tag).evaluate(
    (node, queried) => node.shadowRoot?.querySelector(queried)?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
    selector,
  );
}

test('large collections render bounded windows and name omitted content', async ({ page }) => {
  await openEntry(page, 'DataGrid');
  await setProps(page, 'aui-data-grid', {
    columns: [{ key: 'name', label: 'Name', kind: 'text' }],
    rows: Array.from({ length: 205 }, (_, index) => ({ name: `Row ${index + 1}` })),
  });
  expect(await shadowCount(page, 'aui-data-grid', 'tbody tr')).toBe(200);
  expect(await shadowText(page, 'aui-data-grid', '.row-limit-note')).toContain('Rows 1 to 200 of 205');
  await page.locator('aui-data-grid').getByRole('button', { name: 'Next', exact: true }).click();
  expect(await shadowCount(page, 'aui-data-grid', 'tbody tr')).toBe(5);
  expect(await shadowText(page, 'aui-data-grid', '.row-limit-note')).toContain('Rows 201 to 205 of 205');

  await openEntry(page, 'TaskList');
  await setProps(page, 'aui-task-list', {
    current: 'task-104',
    tasks: Array.from({ length: 105 }, (_, index) => ({
      id: `task-${index}`,
      title: `Task ${index + 1}`,
      status: index === 104 ? 'current' : 'pending',
    })),
  });
  expect(await shadowCount(page, 'aui-task-list', '.task')).toBe(100);
  expect(await shadowText(page, 'aui-task-list', '.omission-before')).toContain('5 tasks before this view are not shown');

  await openEntry(page, 'RecordList');
  await setProps(page, 'aui-record-list', {
    records: Array.from({ length: 105 }, (_, index) => ({
      id: `record-${index}`,
      title: `Record ${index + 1}`,
    })),
  });
  expect(await shadowCount(page, 'aui-record-list', '.record')).toBe(100);
  expect(await shadowText(page, 'aui-record-list', '.omission-after')).toContain('5 records after this view are not shown');

  await openEntry(page, 'Transcript');
  await setProps(page, 'aui-transcript', {
    entries: Array.from({ length: 105 }, (_, index) => ({
      id: `message-${index}`,
      speaker: index % 2 === 0 ? 'user' : 'agent',
      content: `Message ${index + 1}`,
      at: 'now',
    })),
  });
  expect(await shadowCount(page, 'aui-transcript', '.entry')).toBe(100);
  expect(await shadowText(page, 'aui-transcript', '.omission')).toContain('5 earlier messages are outside this view');

  await openEntry(page, 'Chart');
  await setProps(page, 'aui-chart', {
    preferTable: true,
    categories: Array.from({ length: 205 }, (_, index) => `Period ${index + 1}`),
    series: [{ name: 'Revenue', values: Array.from({ length: 205 }, (_, index) => index + 1) }],
  });
  expect(await shadowCount(page, 'aui-chart', 'tbody tr')).toBe(200);
  expect(await shadowText(page, 'aui-chart', '.window-note')).toContain('5 later periods are not rendered');

  await openEntry(page, 'StatTile');
  await setProps(page, 'aui-stat-tile', {
    trend: Array.from({ length: 200 }, (_, index) => index + 1),
  });
  const sparkCommands = await page.locator('aui-stat-tile').evaluate((node) =>
    node.shadowRoot?.querySelector('.spark-line')?.getAttribute('d')?.match(/[ML]/g)?.length ?? 0,
  );
  expect(sparkCommands).toBe(120);

  await openEntry(page, 'FactGrid');
  await setProps(page, 'aui-fact-grid', {
    facts: Array.from({ length: 101 }, (_, index) => ({
      id: `fact-${index}`,
      term: `Fact ${index + 1}`,
      value: 'Known',
    })),
  });
  expect(await shadowCount(page, 'aui-fact-grid', '.fact')).toBe(0);
  expect(await shadowCount(page, 'aui-fact-grid', '.state[data-kind="error"]')).toBe(1);
});

test('long plain text stays bounded and does not overflow a narrow host', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const unbroken = 'unbroken';
  const cases = [
    {
      entry: 'DiffView',
      tag: 'aui-diff',
      props: {
        beforeText: `${unbroken.repeat(20)}\n`.repeat(220),
        afterText: `${unbroken.repeat(20)}\n`.repeat(220),
      },
      proof: '.omission',
    },
    {
      entry: 'StreamingText',
      tag: 'aui-streaming-text',
      props: { text: unbroken.repeat(8_200) },
      proof: '.truncation:not([hidden])',
    },
    {
      entry: 'ReasoningPanel',
      tag: 'aui-reasoning-panel',
      props: { summary: unbroken.repeat(400), detail: unbroken.repeat(2_600), open: true },
      proof: '.omission:not([hidden])',
    },
    {
      entry: 'ArtifactPreview',
      tag: 'aui-artifact-preview',
      props: {
        title: unbroken.repeat(100),
        description: unbroken.repeat(600),
        artifactType: unbroken.repeat(20),
        sizeLabel: unbroken.repeat(20),
      },
      proof: '.title',
    },
    {
      entry: 'StatTile',
      tag: 'aui-stat-tile',
      props: {
        label: 'L'.repeat(160),
        value: '9'.repeat(256),
        unit: 'U'.repeat(48),
        caption: 'C'.repeat(200),
      },
      proof: '.value',
    },
    {
      entry: 'FactGrid',
      tag: 'aui-fact-grid',
      props: {
        facts: Array.from({ length: 100 }, (_, index) => ({
          id: `fact-${index}`,
          term: 'T'.repeat(160),
          value: 'V'.repeat(512),
          note: 'N'.repeat(240),
        })),
      },
      proof: '.fact',
    },
  ] as const;

  for (const candidate of cases) {
    await openEntry(page, candidate.entry);
    await page.evaluate(() => {
      const shell = (window as unknown as { __VISUAL_SHELL__: HTMLElement }).__VISUAL_SHELL__;
      shell.style.setProperty('inline-size', '100%');
      shell.style.setProperty('max-inline-size', '100%');
      shell.style.setProperty('box-sizing', 'border-box');
    });
    await setProps(page, candidate.tag, candidate.props);

    expect(await shadowCount(page, candidate.tag, candidate.proof), candidate.entry).toBeGreaterThan(0);
    const layout = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      page: document.documentElement.scrollWidth,
      shell: (window as unknown as { __VISUAL_SHELL__: HTMLElement }).__VISUAL_SHELL__.getBoundingClientRect().width,
    }));
    expect(layout.page, `${candidate.entry} overflowed the narrow page`).toBeLessThanOrEqual(layout.viewport);
    expect(layout.shell, `${candidate.entry} escaped the narrow host`).toBeLessThanOrEqual(layout.viewport);
  }
});

test('bounded interactive surfaces retain native keyboard focus', async ({ page }) => {
  const cases = [
    { entry: 'DataGrid', tag: 'aui-data-grid', control: 'button.head', key: 'Enter' },
    { entry: 'ReasoningPanel', tag: 'aui-reasoning-panel', control: 'button.trigger', key: 'Enter' },
    { entry: 'ArtifactPreview', tag: 'aui-artifact-preview', control: 'button[part="open-button"]', key: 'Enter' },
    { entry: 'FileUpload', tag: 'aui-file-upload', control: 'input[type="file"]', key: 'Tab' },
  ] as const;

  for (const candidate of cases) {
    await openEntry(page, candidate.entry);
    const component = page.locator(candidate.tag);
    const control = component.locator(candidate.control).first();
    await control.focus();
    expect(await component.evaluate((node, selector) => node.shadowRoot?.activeElement?.matches(selector) ?? false, candidate.control), candidate.entry).toBe(true);

    if (candidate.key === 'Enter') {
      await page.keyboard.press(candidate.key);
      expect(await component.evaluate((node) => node.shadowRoot?.activeElement?.tagName === 'BUTTON'), candidate.entry).toBe(true);
    }
  }
});

test('single-file drops read metadata only for the accepted file', async ({ page }) => {
  await openEntry(page, 'FileUpload');
  const detail = await page.locator('aui-file-upload').evaluate((node) => {
    const element = node as LitElement;
    element.multiple = false;
    const dropzone = element.shadowRoot?.querySelector<HTMLElement>('.dropzone');
    if (!dropzone) throw new Error('FileUpload dropzone was not rendered');

    let requested: unknown;
    element.addEventListener('aui-file-drop-requested', (event) => {
      requested = (event as CustomEvent).detail;
    });
    const first = { name: 'accepted.txt', size: 12, type: 'text/plain', lastModified: 1 };
    const files = {
      0: first,
      get 1(): never {
        throw new Error('metadata for a rejected file was read');
      },
      length: 2,
    };
    const event = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: { files } });
    dropzone.dispatchEvent(event);
    return requested;
  });

  expect(detail).toEqual({
    files: [{ name: 'accepted.txt', size: 12, type: 'text/plain', lastModified: 1 }],
    rejectedCount: 1,
    accept: '.pdf,.docx,image/png',
  });
});
