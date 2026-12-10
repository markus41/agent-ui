import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './change-preview.js';
import { ChangePreviewEntry, type ChangePreview } from './change-preview.js';

async function mount(props: Partial<ChangePreview>): Promise<ChangePreview> {
  const el = document.createElement('aui-change-preview') as ChangePreview;
  Object.assign(el, { label: 'Proposed change', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const HUNKS = [
  { key: 'h1', label: 'Paragraph 1', before: 'one', after: 'uno', decision: 'accepted' as const },
  { key: 'h2', before: 'two', after: 'dos' },
];
const SOURCES = [
  { key: 'email', label: 'E-mail', samples: ['a@example.com'], targetKey: 'email' },
  { key: 'name', label: 'Name', targetKey: 'name', ambiguous: true },
  { key: 'notes', label: 'Notes', targetKey: '' },
];
const TARGETS = [{ key: 'email', label: 'Email', required: true }, { key: 'name', label: 'Display name' }, { key: 'phone', label: 'Phone', required: true }];

const counts = (el: ChangePreview) => Object.fromEntries([...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-count]')].map((node) => [node.dataset.count, Number(node.querySelector('dd')?.textContent)]));
const part = (el: ChangePreview, name: string) => el.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${name}"]`)!;

describe('ChangePreview text mode', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('shows each hunk as a before/after diff with pressed decisions and a summary', async () => {
    const el = await mount({ mode: 'text', hunks: HUNKS });
    const diffs = el.shadowRoot!.querySelectorAll('aui-diff');
    expect(diffs).toHaveLength(2);
    expect((diffs[0] as HTMLElement & { beforeText: string }).beforeText).toBe('one');
    expect(counts(el)).toEqual({ accepted: 1, skipped: 0, pending: 1 });
    expect(part(el, 'accept-button').getAttribute('aria-pressed')).toBe('true');
    expect(el.shadowRoot!.querySelectorAll('.hunk-label')[1]?.textContent).toBe('Change 2');
  });

  it('requests hunk toggles and blocks apply while any hunk is pending', async () => {
    const el = await mount({ mode: 'text', hunks: HUNKS });
    const events: [string, unknown][] = [];
    for (const name of ['aui-change-preview-hunk-toggle-requested', 'aui-change-preview-apply-requested']) el.addEventListener(name, (event) => events.push([name, (event as CustomEvent).detail]));
    const hunks = el.shadowRoot!.querySelectorAll('.hunk');
    hunks[0]!.querySelector<HTMLButtonElement>('[part="accept-button"]')!.click();
    hunks[1]!.querySelector<HTMLButtonElement>('[part="skip-button"]')!.click();
    expect(events).toEqual([
      ['aui-change-preview-hunk-toggle-requested', { hunkKey: 'h1', decision: 'pending' }],
      ['aui-change-preview-hunk-toggle-requested', { hunkKey: 'h2', decision: 'skipped' }],
    ]);
    expect(part(el, 'apply-button').disabled).toBe(true);

    el.hunks = [HUNKS[0]!, { ...HUNKS[1]!, decision: 'skipped' }];
    await el.updateComplete;
    part(el, 'apply-button').click();
    expect(events.at(-1)).toEqual(['aui-change-preview-apply-requested', { mode: 'text', acceptedHunkKeys: ['h1'], mappings: [], changedCellCount: 0 }]);
  });
});

describe('ChangePreview columns mode', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('warns about unmapped, ambiguous, and missing required columns and blocks apply', async () => {
    const el = await mount({ mode: 'columns', sourceColumns: SOURCES, targetColumns: TARGETS });
    expect(counts(el)).toEqual({ mapped: 1, unmapped: 1, ambiguous: 1, missing: 1 });
    const rows = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.mapping')];
    expect(rows.map((row) => row.dataset.issue)).toEqual(['mapped', 'ambiguous', 'unmapped']);
    expect(rows[0]!.querySelector('.samples')?.textContent).toBe('a@example.com');
    expect(el.shadowRoot!.querySelector('.warning')?.textContent).toContain('Phone');
    expect(part(el, 'apply-button').disabled).toBe(true);
  });

  it('re-emits a select change as a mapping request and applies a clean mapping', async () => {
    const el = await mount({ mode: 'columns', sourceColumns: SOURCES, targetColumns: TARGETS });
    const events: [string, unknown][] = [];
    for (const name of ['aui-change-preview-mapping-change-requested', 'aui-select-changed', 'aui-change-preview-apply-requested']) document.body.addEventListener(name, (event) => events.push([name, (event as CustomEvent).detail]));
    const select = el.shadowRoot!.querySelectorAll('aui-select')[2]!;
    expect((select as HTMLElement & { label: string }).label).toBe('Target for Notes');
    select.dispatchEvent(new CustomEvent('aui-select-changed', { detail: { value: 'phone' }, bubbles: true, composed: true }));
    expect(events).toEqual([['aui-change-preview-mapping-change-requested', { sourceKey: 'notes', targetKey: 'phone' }]]);

    el.sourceColumns = [SOURCES[0]!, { ...SOURCES[1]!, ambiguous: false }, { ...SOURCES[2]!, targetKey: 'phone' }];
    await el.updateComplete;
    part(el, 'apply-button').click();
    expect(events.at(-1)).toEqual(['aui-change-preview-apply-requested', {
      mode: 'columns', acceptedHunkKeys: [], changedCellCount: 0,
      mappings: [{ sourceKey: 'email', targetKey: 'email' }, { sourceKey: 'name', targetKey: 'name' }, { sourceKey: 'notes', targetKey: 'phone' }],
    }]);
  });

  it('leaves a source whose target key is unknown out of the applied mappings', async () => {
    const el = await mount({ mode: 'columns', sourceColumns: [SOURCES[0]!, { key: 'stale', label: 'Stale', targetKey: 'gone' }], targetColumns: TARGETS.slice(0, 2) });
    expect(el.shadowRoot!.querySelectorAll<HTMLElement>('.mapping')[1]?.dataset.issue).toBe('unmapped');
    const events: unknown[] = [];
    el.addEventListener('aui-change-preview-apply-requested', (event) => events.push((event as CustomEvent).detail));
    part(el, 'apply-button').click();
    expect(events).toEqual([{ mode: 'columns', acceptedHunkKeys: [], changedCellCount: 0, mappings: [{ sourceKey: 'email', targetKey: 'email' }] }]);
  });

  it('treats two sources on one target as ambiguous', async () => {
    const el = await mount({ mode: 'columns', sourceColumns: [SOURCES[0]!, { key: 'mail2', label: 'Mail', targetKey: 'email' }], targetColumns: TARGETS.slice(0, 2) });
    expect(counts(el).ambiguous).toBe(2);
  });
});

describe('ChangePreview sheet mode', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('builds a data grid that marks changed cells in words and counts them', async () => {
    const el = await mount({
      mode: 'sheet',
      sheetColumns: [{ key: 'qty', label: 'Quantity' }, { key: 'price', label: 'Price' }],
      sheetRows: [{ key: 'r1', label: '1', before: { qty: 4, price: 10 }, after: { qty: 5, price: 10 } }, { key: 'r2', label: '2', before: { qty: 1, price: 2 }, after: { qty: 1, price: 2 } }],
    });
    expect(counts(el)).toEqual({ cells: 1, rows: 1 });
    const grid = el.shadowRoot!.querySelector('aui-data-grid') as HTMLElement & { rows: Record<string, unknown>[] };
    expect(grid.rows[0]).toEqual({ __row: '1', qty: { value: '5 (was 4)', tone: 'warning' }, price: '10' });
    const events: unknown[] = [];
    el.addEventListener('aui-change-preview-apply-requested', (event) => events.push((event as CustomEvent).detail));
    part(el, 'apply-button').click();
    expect(events).toEqual([{ mode: 'sheet', acceptedHunkKeys: [], mappings: [], changedCellCount: 1 }]);
  });
});

describe('ChangePreview sheet typed comparison', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('counts a type-only or null-to-blank change as changed and allows apply', async () => {
    const el = await mount({
      mode: 'sheet',
      sheetColumns: [{ key: 'id', label: 'Id' }, { key: 'note', label: 'Note' }],
      sheetRows: [{ key: 'r1', label: '1', before: { id: 1, note: null }, after: { id: '1', note: '' } }],
    });
    expect(counts(el)).toEqual({ cells: 2, rows: 1 });
    expect(part(el, 'apply-button').disabled).toBe(false);
  });
});

describe('ChangePreview states', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('discards on request, refuses requests unless ready, and falls back honestly', async () => {
    const el = await mount({ mode: 'text', hunks: HUNKS });
    const events: unknown[] = [];
    el.addEventListener('aui-change-preview-discard-requested', (event) => events.push((event as CustomEvent).detail));
    part(el, 'discard-button').click();
    expect(events).toEqual([{ mode: 'text' }]);

    for (const props of [{ state: 'streaming' }, { state: 'offline' }, { disabled: true }] as const) {
      const blocked = await mount({ mode: 'text', hunks: HUNKS, ...(props as Partial<ChangePreview>) });
      expect(part(blocked, 'discard-button').disabled).toBe(true);
      expect(blocked.shadowRoot!.querySelectorAll('aui-diff')).toHaveLength(2);
    }
    expect((await mount({ mode: 'sheet' })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    expect((await mount({ mode: 'text', hunks: [HUNKS[0]!, HUNKS[0]!] })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect((await mount({ mode: 'text', hunks: [null] as never })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect((await mount({ mode: 'sheet', sheetRows: [{ key: 'r' }] as never })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect((await mount({ mode: 'bogus' as never, hunks: HUNKS })).shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('declares states, described props, events, and parts', () => {
    for (const state of REQUIRED_STATES) expect(ChangePreviewEntry.states[state]).toBeDefined();
    for (const schema of Object.values(ChangePreviewEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(Object.values(ChangePreviewEntry.events).map((event) => event.browserName)).toEqual(['aui-change-preview-hunk-toggle-requested', 'aui-change-preview-mapping-change-requested', 'aui-change-preview-apply-requested', 'aui-change-preview-discard-requested']);
  });
});
