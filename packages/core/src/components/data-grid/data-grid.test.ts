import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import './data-grid.js';
import { DataGridEntry, MAX_RENDERED_ROWS, type DataGrid, type GridColumn, type GridRow } from './data-grid.js';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';

afterEach(() => clearLocaleContext(document));

const COLUMNS: GridColumn[] = [
  { key: 'name', label: 'Client' },
  { key: 'amount', label: 'Amount', kind: 'number' },
  { key: 'status', label: 'Status', kind: 'badge' },
  { key: 'ref', label: 'Reference', sortable: false },
];

const ROWS = [
  { name: 'Northwind', amount: 10, status: { value: 'Paid', tone: 'success' }, ref: 'A-1' },
  { name: 'Contoso', amount: 9, status: { value: 'Overdue', tone: 'danger' }, ref: 'A-2' },
  { name: 'Adventure', amount: 120, status: { value: 'Draft' }, ref: 'A-3' },
] satisfies GridRow[];

async function mount(props: Partial<DataGrid> = {}): Promise<DataGrid> {
  const el = document.createElement('aui-data-grid') as DataGrid;
  Object.assign(el, props);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function bodyText(el: DataGrid, selector: string): string[] {
  return [...(el.shadowRoot?.querySelectorAll(selector) ?? [])].map((n) => n.textContent?.trim() ?? '');
}

describe('DataGrid element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('routes fallback, row, and accessible copy through the message provider', async () => {
    setLocaleContext(document, { messages: ({ id, values }) => `[${id}:${values.row ?? ''}]` });
    const el = await mount({ columns: COLUMNS, rows: ROWS, selectable: true, state: 'error' });
    expect(el.shadowRoot?.querySelector('th.select')?.textContent?.trim()).toBe('[dataGrid.pick:]');
    expect(el.shadowRoot?.querySelector('td.select input')?.getAttribute('aria-label')).toBe(
      '[dataGrid.selectRow:1]',
    );
    expect(el.shadowRoot?.querySelector('.state-title')?.textContent).toBe('[dataGrid.state.error.title:]');
    expect(el.shadowRoot?.querySelector('.state-detail')?.textContent).toBe('[dataGrid.state.error.detail:]');
    expect(el.shadowRoot?.querySelector('.state-action')?.textContent).toBe('[dataGrid.state.error.action:]');
  });

  it('renders one row per record and one cell per column', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    expect(el.shadowRoot?.querySelectorAll('tbody tr')).toHaveLength(3);
    expect(el.shadowRoot?.querySelectorAll('tbody tr:first-child td')).toHaveLength(4);
  });

  it('pages a large data set while keeping the rendered row count bounded', async () => {
    const rows = Array.from({ length: MAX_RENDERED_ROWS + 5 }, (_, index) => ({ name: `Client ${index}` }));
    const el = await mount({ columns: COLUMNS, rows });

    expect(el.shadowRoot?.querySelectorAll('tbody tr')).toHaveLength(MAX_RENDERED_ROWS);
    expect(el.shadowRoot?.querySelector('table')?.getAttribute('aria-describedby')).toBe('row-limit-note');
    const note = el.shadowRoot?.querySelector('#row-limit-note');
    expect(note?.getAttribute('role')).toBe('status');
    expect(note?.textContent).toContain(`Rows 1 to ${MAX_RENDERED_ROWS} of ${MAX_RENDERED_ROWS + 5}`);
    const next = el.shadowRoot?.querySelectorAll('.page-actions aui-button')[1];
    expect(next?.shadowRoot?.querySelector('button')).not.toBeNull();
    next?.shadowRoot?.querySelector('button')?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelectorAll('tbody tr')).toHaveLength(5);
    expect(el.shadowRoot?.querySelector('#row-limit-note')?.textContent).toContain(`Rows 201 to 205 of 205`);
    expect(el.rows).toBe(rows);
    expect(rows.map((row) => row.name)).toEqual(
      Array.from({ length: MAX_RENDERED_ROWS + 5 }, (_, index) => `Client ${index}`),
    );
  });

  it('does not add an omission notice when every row is rendered', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    expect(el.shadowRoot?.querySelector('#row-limit-note')).toBeNull();
    expect(el.shadowRoot?.querySelector('table')?.hasAttribute('aria-describedby')).toBe(false);
  });

  it('right-aligns numeric columns so figures compare down the column', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    const headers = [...(el.shadowRoot?.querySelectorAll('th') ?? [])];
    expect(headers[1]?.classList.contains('num')).toBe(true);
    expect(headers[0]?.classList.contains('num')).toBe(false);
  });

  it('renders a badge cell with its tone', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    const badge = el.shadowRoot?.querySelector('.badge');
    expect(badge?.textContent?.trim()).toBe('Paid');
    expect(badge?.getAttribute('data-tone')).toBe('success');
  });

  it('omits data-tone on a badge that has no tone', async () => {
    const el = await mount({ columns: COLUMNS, rows: [ROWS[2]!] });
    expect(el.shadowRoot?.querySelector('.badge')?.hasAttribute('data-tone')).toBe(false);
  });

  it('groups a numeric cell so a large figure reads at a glance', async () => {
    const el = await mount({
      columns: [{ key: 'n', label: 'N', kind: 'number' }],
      rows: [{ n: 213900 }],
    });
    expect(el.shadowRoot?.querySelector('td')?.textContent?.trim()).toBe('213,900');
  });

  it('formats numbers and dates from the provided locale context', async () => {
    setLocaleContext(document, { locale: 'de-DE', timeZone: 'Europe/Berlin' });
    const el = await mount({
      columns: [
        { key: 'amount', label: 'Amount', kind: 'number' },
        { key: 'date', label: 'Date', kind: 'date' },
      ],
      rows: [{ amount: 213900, date: '2026-08-24T01:00:00Z' }],
    });
    expect(bodyText(el, 'tbody td')).toEqual(['213.900', '24. Aug. 2026']);
  });

  it('rerenders when its locale provider changes', async () => {
    const el = await mount({
      columns: [{ key: 'amount', label: 'Amount', kind: 'number' }],
      rows: [{ amount: 1234.5 }],
    });
    expect(bodyText(el, 'tbody td')).toEqual(['1,234.5']);
    setLocaleContext(document, { locale: 'de-DE' });
    await el.updateComplete;
    expect(bodyText(el, 'tbody td')).toEqual(['1.234,5']);
  });

  it('leaves a non-numeric value in a numeric column exactly as sent', async () => {
    const el = await mount({
      columns: [{ key: 'n', label: 'N', kind: 'number' }],
      rows: [{ n: '00042-B' }],
    });
    expect(el.shadowRoot?.querySelector('td')?.textContent?.trim()).toBe('00042-B');
  });

  it('does not group a text column that happens to hold a number', async () => {
    const el = await mount({
      columns: [{ key: 'n', label: 'N' }],
      rows: [{ n: 213900 }],
    });
    expect(el.shadowRoot?.querySelector('td')?.textContent?.trim()).toBe('213900');
  });

  it('renders an empty cell for a key no row carries, rather than "undefined"', async () => {
    const el = await mount({ columns: COLUMNS, rows: [{ name: 'Solo' }] });
    expect(bodyText(el, 'tbody td')).toEqual(['Solo', '', '', '']);
  });
});

describe('DataGrid sorting', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  async function clickHeader(el: DataGrid, index: number): Promise<void> {
    const buttons = [...(el.shadowRoot?.querySelectorAll('th button.head') ?? [])] as HTMLButtonElement[];
    buttons[index]?.click();
    await el.updateComplete;
  }

  it('sorts ascending on first press and descending on the second', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    await clickHeader(el, 0);
    expect(bodyText(el, 'tbody tr td:first-child')).toEqual(['Adventure', 'Contoso', 'Northwind']);
    await clickHeader(el, 0);
    expect(bodyText(el, 'tbody tr td:first-child')).toEqual(['Northwind', 'Contoso', 'Adventure']);
  });

  it('sorts numbers by value, not by their text', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    await clickHeader(el, 1);
    expect(bodyText(el, 'tbody tr td:nth-child(2)')).toEqual(['9', '10', '120']);
  });

  it('sorts numeric-looking strings numerically too', async () => {
    const el = await mount({
      columns: [{ key: 'n', label: 'N', kind: 'number' }],
      rows: [{ n: '10' }, { n: '9' }, { n: '120' }],
    });
    await clickHeader(el, 0);
    expect(bodyText(el, 'tbody td')).toEqual(['9', '10', '120']);
  });

  it('sorts a badge column by the badge value', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    await clickHeader(el, 2);
    expect(bodyText(el, 'tbody tr td:nth-child(3)')).toEqual(['Draft', 'Overdue', 'Paid']);
  });

  it('gives a non-sortable column no control and no aria-sort at all', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    const headers = [...(el.shadowRoot?.querySelectorAll('th') ?? [])];
    expect(headers[3]?.querySelector('button')).toBeNull();
    // "none" would claim the column is sortable but unsorted, which is wrong.
    expect(headers[3]?.hasAttribute('aria-sort')).toBe(false);
  });

  it('marks a sortable-but-unsorted column aria-sort="none"', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    expect(el.shadowRoot?.querySelector('th')?.getAttribute('aria-sort')).toBe('none');
  });

  it('moves aria-sort to whichever column is sorted', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    await clickHeader(el, 1);
    const headers = [...(el.shadowRoot?.querySelectorAll('th') ?? [])];
    expect(headers[0]?.getAttribute('aria-sort')).toBe('none');
    expect(headers[1]?.getAttribute('aria-sort')).toBe('ascending');
  });

  it('reports the sort so a controlled consumer can own it instead', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    const seen: unknown[] = [];
    el.addEventListener('aui-sort', (e) => seen.push((e as CustomEvent).detail));
    await clickHeader(el, 0);
    expect(seen).toEqual([{ key: 'name', direction: 'ascending' }]);
  });

  it('leaves the given rows untouched when nothing is sorted', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    expect(bodyText(el, 'tbody tr td:first-child')).toEqual(['Northwind', 'Contoso', 'Adventure']);
  });

  it('does not mutate the rows array it was given', async () => {
    const rows = [...ROWS];
    const el = await mount({ columns: COLUMNS, rows });
    await clickHeader(el, 0);
    expect(rows.map((r) => r.name)).toEqual(['Northwind', 'Contoso', 'Adventure']);
  });

  it('keeps selection attached to its source row when sorting changes display order', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, selectable: true });
    (el.shadowRoot?.querySelector('td.select input') as HTMLInputElement).click();
    await el.updateComplete;

    await clickHeader(el, 0);

    const displayedRows = [...(el.shadowRoot?.querySelectorAll('tbody tr') ?? [])];
    expect(displayedRows.map((row) => row.querySelector('td:nth-child(2)')?.textContent?.trim())).toEqual([
      'Adventure',
      'Contoso',
      'Northwind',
    ]);
    expect(displayedRows.map((row) => row.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true']);
    expect(
      displayedRows.map((row) => (row.querySelector('input') as HTMLInputElement).checked),
    ).toEqual([false, false, true]);
  });
});

describe('DataGrid personalization', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('declares non-destructive defaults for a host with no saved preferences', () => {
    expect(DataGridEntry.personalization?.parse({})).toEqual({
      hiddenColumns: [],
      columnOrder: [],
      density: 'comfortable',
    });
  });

  it('hides the columns this person has hidden', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, hiddenColumns: ['amount', 'ref'] });
    expect(bodyText(el, 'th .head').map((t) => t.replace(/[▲▼]/g, '').trim())).toEqual([
      'Client',
      'Status',
    ]);
  });

  it('reorders columns to this person"s preference', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, columnOrder: ['status', 'name'] });
    expect(bodyText(el, 'th .head').map((t) => t.replace(/[▲▼]/g, '').trim())).toEqual([
      'Status',
      'Client',
      'Amount',
      'Reference',
    ]);
  });

  it('keeps unlisted columns in their authored order after the ranked ones', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, columnOrder: ['ref'] });
    expect(bodyText(el, 'th .head').map((t) => t.replace(/[▲▼]/g, '').trim())).toEqual([
      'Reference',
      'Client',
      'Amount',
      'Status',
    ]);
  });

  it('applies hiding and reordering together', async () => {
    const el = await mount({
      columns: COLUMNS,
      rows: ROWS,
      hiddenColumns: ['amount'],
      columnOrder: ['status'],
    });
    expect(bodyText(el, 'th .head').map((t) => t.replace(/[▲▼]/g, '').trim())).toEqual([
      'Status',
      'Client',
      'Reference',
    ]);
  });

  it('reflects density so the stylesheet can tighten rows', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, density: 'compact' });
    expect(el.getAttribute('data-density')).toBe('compact');
  });

  it('defaults to comfortable density', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    expect(el.getAttribute('data-density')).toBe('comfortable');
  });

  it('drops cells for hidden columns, not just their headers', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, hiddenColumns: ['amount', 'ref'] });
    expect(el.shadowRoot?.querySelectorAll('tbody tr:first-child td')).toHaveLength(2);
  });
});

describe('DataGrid selection', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows no selection column unless asked', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    expect(el.shadowRoot?.querySelector('td.select')).toBeNull();
  });

  it('reports the selected row indexes in order', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, selectable: true });
    const seen: unknown[] = [];
    el.addEventListener('aui-selection-change', (e) => seen.push((e as CustomEvent).detail));
    const boxes = [...(el.shadowRoot?.querySelectorAll('td.select input') ?? [])] as HTMLInputElement[];
    boxes[2]?.click();
    boxes[0]?.click();
    await el.updateComplete;
    expect(seen).toEqual([{ indexes: [2] }, { indexes: [0, 2] }]);
  });

  it('deselects on a second press', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, selectable: true });
    const seen: unknown[] = [];
    el.addEventListener('aui-selection-change', (e) => seen.push((e as CustomEvent).detail));
    const box = el.shadowRoot?.querySelector('td.select input') as HTMLInputElement;
    box.click();
    box.click();
    await el.updateComplete;
    expect(seen).toEqual([{ indexes: [0] }, { indexes: [] }]);
  });

  it('marks the selected row for assistive technology', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, selectable: true });
    (el.shadowRoot?.querySelector('td.select input') as HTMLInputElement).click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('tbody tr')?.getAttribute('aria-selected')).toBe('true');
  });

  it('keeps selection attached to the same record after sorting', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, selectable: true });
    const seen: unknown[] = [];
    el.addEventListener('aui-selection-change', (e) => seen.push((e as CustomEvent).detail));

    (el.shadowRoot?.querySelector('td.select input') as HTMLInputElement).click();
    (el.shadowRoot?.querySelector('th button.head') as HTMLButtonElement).click();
    await el.updateComplete;

    const selectedRow = el.shadowRoot?.querySelector('tbody tr[aria-selected="true"]');
    expect(selectedRow?.textContent).toContain('Northwind');
    expect(selectedRow?.querySelector('input')?.checked).toBe(true);

    const firstSortedBox = el.shadowRoot?.querySelector('td.select input') as HTMLInputElement;
    firstSortedBox.click();
    await el.updateComplete;
    expect(seen).toEqual([{ indexes: [0] }, { indexes: [0, 2] }]);
  });

  it('gives every checkbox a distinct accessible name', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, selectable: true });
    const labels = [...(el.shadowRoot?.querySelectorAll('td.select input') ?? [])].map((n) =>
      n.getAttribute('aria-label'),
    );
    expect(labels).toEqual(['Select row 1', 'Select row 2', 'Select row 3']);
  });
});

describe('DataGrid states', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows the table and hides the state block when ready', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, state: 'ready' });
    expect(el.shadowRoot?.querySelector('.scroll')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(true);
  });

  it.each(['empty', 'error'])('replaces the table in the %s state', async (state) => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, state: state as DataGrid['state'] });
    expect(el.shadowRoot?.querySelector('.scroll')?.hasAttribute('hidden')).toBe(true);
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(false);
  });

  it('keeps the table in the tree as the reserved-box spacer while loading, inert and hidden in ink', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, state: 'loading' });
    // Not `.scroll[hidden]` any more: the reserved-size contract keeps the
    // real table in the tree so its box is the one measured
    // (`docs/components/states.md`, "Reserved size"); `.state-keep-content`
    // hides its ink and takes it out of the tab order instead.
    expect(el.shadowRoot?.querySelector('.scroll')?.hasAttribute('hidden')).toBe(false);
    const spacer = el.shadowRoot?.querySelector('.state-keep-content');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.querySelector('.scroll')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state-keep[data-kind="loading"]')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(false);
  });

  it.each(['streaming', 'offline'])(
    'shows the rows already received alongside the %s notice',
    async (state) => {
      const el = await mount({ columns: COLUMNS, rows: ROWS, state: state as DataGrid['state'] });
      expect(el.shadowRoot?.querySelector('.scroll')?.hasAttribute('hidden')).toBe(false);
      expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(false);
    },
  );

  it('draws a header rule over three rows of cells at its own column count while loading', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    // The whole table is hidden while loading, so the silhouette carries the
    // header line as well as the rows — and the rows have this grid's columns
    // in them, not a generic panel that says nothing about the shape coming.
    expect(skeleton?.querySelectorAll('.sk-row').length).toBe(3);
    for (const row of skeleton?.querySelectorAll('.sk-row') ?? []) {
      expect(row.querySelectorAll('.sk-line').length).toBe(COLUMNS.length);
    }
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('narrows the silhouette to the columns this person kept', async () => {
    const el = await mount({
      columns: COLUMNS,
      rows: ROWS,
      hiddenColumns: ['status', 'ref'],
      state: 'loading',
    });
    const row = el.shadowRoot?.querySelector('.state-skeleton .sk-row');
    expect(row?.querySelectorAll('.sk-line').length).toBe(2);
  });

  it('shows the live indicator while streaming and the stale marker while offline', async () => {
    const streaming = await mount({ columns: COLUMNS, rows: ROWS, state: 'streaming' });
    expect(streaming.shadowRoot?.querySelector('.state .state-dots')).not.toBeNull();
    const offline = await mount({ columns: COLUMNS, rows: ROWS, state: 'offline' });
    expect(offline.shadowRoot?.querySelector('.state .state-stale:not([hidden])')).not.toBeNull();
    expect(offline.shadowRoot?.textContent).toContain('Northwind');
  });

  it('draws no extra row while streaming — the reserved box is what keeps the table from reflowing', async () => {
    // A placeholder row used to be added here to hold a row's worth of height
    // against the next one landing; the reserved-size contract now holds the
    // table's WHOLE box directly (`docs/components/states.md`, "Reserved
    // size"), and an extra row would itself grow the table past `ready`'s own
    // box, which is exactly the drift this contract exists to remove.
    const el = await mount({ columns: COLUMNS, rows: ROWS, state: 'streaming' });
    expect(el.shadowRoot?.querySelectorAll('tbody tr')).toHaveLength(ROWS.length);
    expect(el.shadowRoot?.querySelector('.skeleton')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state-keep.state-reserved[data-kind="streaming"]')).not.toBeNull();
  });

  it('announces an error assertively and everything else politely', async () => {
    const errored = await mount({ columns: COLUMNS, state: 'error' });
    expect(errored.shadowRoot?.querySelector('.state')?.getAttribute('role')).toBe('alert');
    const loading = await mount({ columns: COLUMNS, state: 'loading' });
    expect(loading.shadowRoot?.querySelector('.state')?.getAttribute('role')).toBe('status');
  });

  it('keeps the state node mounted across transitions so it can be announced', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, state: 'ready' });
    const first = el.shadowRoot?.querySelector('.state');
    el.state = 'error';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.state')).toBe(first);
  });

  it('coerces an unrecognised state to error rather than throwing', async () => {
    const el = await mount({ columns: COLUMNS, state: 'Loading' as DataGrid['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it.each([
    ['columns', null],
    ['columns', [{ key: 'name' }]],
    ['rows', null],
    ['rows', ['not-a-row']],
    ['rows', [{ name: [] }]],
    ['rows', [{ name: { value: { nested: true } } }]],
    ['hiddenColumns', null],
    ['hiddenColumns', ['amount', 42]],
    ['columnOrder', null],
    ['columnOrder', ['name', { key: 'amount' }]],
  ])('renders the error state for a malformed direct %s assignment', async (property, value) => {
    const el = await mount({
      columns: COLUMNS,
      rows: ROWS,
      [property]: value,
    } as Partial<DataGrid>);
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('role')).toBe('alert');
  });
});

describe('DataGrid caption', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('names the table and counts its rows', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, label: 'Open invoices' });
    const caption = el.shadowRoot?.querySelector('caption')?.textContent ?? '';
    expect(caption).toContain('Open invoices');
    expect(caption).toContain('3 rows');
  });

  it('says "1 row", not "1 rows"', async () => {
    const el = await mount({ columns: COLUMNS, rows: [ROWS[0]!], label: 'Invoice' });
    expect(el.shadowRoot?.querySelector('caption')?.textContent).toContain('1 row');
  });

  it('renders no caption when unlabelled', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    expect(el.shadowRoot?.querySelector('caption')).toBeNull();
  });
});

describe('DataGrid on a canvas', () => {
  it('offers no expand control until the host says it may', async () => {
    expect((await mount({ label: 'Open invoices' })).shadowRoot?.querySelector('.expand')).toBeNull();
    const offered = await mount({ label: 'Open invoices', expandable: true });
    expect(offered.shadowRoot?.querySelector('.expand')).not.toBeNull();
  });

  it('asks for the canvas and does not resize itself', async () => {
    const el = await mount({ label: 'Open invoices', expandable: true });
    const seen: unknown[] = [];
    el.addEventListener('aui-data-grid-expand-requested', (event) =>
      seen.push((event as CustomEvent).detail),
    );

    el.shadowRoot?.querySelector<HTMLButtonElement>('.expand')?.click();

    expect(seen).toEqual([{ mode: 'fullscreen' }]);
    expect(el.displayMode).toBe('inline');
  });

  it('asks to go back inline once the host has put it on a canvas', async () => {
    const el = await mount({ label: 'Open invoices', expandable: true, displayMode: 'fullscreen' });
    const seen: unknown[] = [];
    el.addEventListener('aui-data-grid-expand-requested', (event) =>
      seen.push((event as CustomEvent).detail),
    );

    el.shadowRoot?.querySelector<HTMLButtonElement>('.expand')?.click();

    expect(seen).toEqual([{ mode: 'inline' }]);
  });

  it('names what expands, not just the verb', async () => {
    const el = await mount({ label: 'Open invoices', expandable: true });
    expect(el.shadowRoot?.querySelector('.expand')?.getAttribute('aria-label')).toBe(
      'Open canvas: Open invoices',
    );
  });

  it('reflects the mode, because the reflow is CSS', async () => {
    const el = await mount({ label: 'Open invoices', displayMode: 'fullscreen' });
    expect(el.getAttribute('display-mode')).toBe('fullscreen');
  });

  it('renders the same rows on a canvas — the row window is a bound, not a height', async () => {
    const inline = await mount({ label: 'Open invoices' });
    const expanded = await mount({ label: 'Open invoices', displayMode: 'fullscreen' });
    expect(expanded.shadowRoot?.querySelectorAll('tbody tr').length).toBe(
      inline.shadowRoot?.querySelectorAll('tbody tr').length,
    );
  });
});

describe('DataGrid declared formatting', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('tones a row by the first matching rule and speaks its label', async () => {
    const el = await mount({
      columns: COLUMNS,
      rows: ROWS,
      formatting: [
        { key: 'amount', op: 'gt', value: 100, tone: 'info', scope: 'row', label: 'Large' },
        { key: 'amount', op: 'gt', value: 50, tone: 'danger', scope: 'row' },
      ],
    });
    const rows = [...el.shadowRoot!.querySelectorAll('tbody tr')];
    expect(rows.map((row) => row.getAttribute('data-tone'))).toEqual([null, null, 'info']);
    expect(rows[2]?.querySelector('.visually-hidden')?.textContent).toBe('Large');
  });

  it('tones one cell, optionally a different column from the one tested', async () => {
    const el = await mount({
      columns: COLUMNS,
      rows: ROWS,
      formatting: [
        { key: 'status', op: 'eq', value: 'Overdue', tone: 'danger', column: 'name', label: 'Overdue' },
        { key: 'amount', op: 'lte', value: '9', tone: 'warning' },
      ],
    });
    const contoso = el.shadowRoot!.querySelectorAll('tbody tr')[1]!;
    const cells = [...contoso.querySelectorAll('td')];
    expect(cells.map((cell) => cell.getAttribute('data-tone'))).toEqual(['danger', 'warning', null, null]);
    expect(el.shadowRoot!.querySelectorAll('td[data-tone]')).toHaveLength(2);
  });

  it('supports contains, empty and not-empty without ordering blanks', async () => {
    const el = await mount({
      columns: [{ key: 'name', label: 'Client' }, { key: 'note', label: 'Note' }],
      rows: [{ name: 'Northwind', note: '' }, { name: 'Contoso', note: 'Call back' }],
      formatting: [
        { key: 'name', op: 'contains', value: 'north', tone: 'success' },
        { key: 'note', op: 'empty', tone: 'neutral' },
        { key: 'note', op: 'lt', value: 'Z', tone: 'danger', scope: 'row' },
      ],
    });
    const rows = [...el.shadowRoot!.querySelectorAll('tbody tr')];
    expect(rows[0]?.getAttribute('data-tone')).toBeNull();
    expect([...rows[0]!.querySelectorAll('td')].map((cell) => cell.getAttribute('data-tone'))).toEqual(['success', 'neutral']);
    expect(rows[1]?.getAttribute('data-tone')).toBe('danger');
  });

  it('keeps formatting attached to its row when sorting reorders the table', async () => {
    const el = await mount({
      columns: COLUMNS,
      rows: ROWS,
      formatting: [{ key: 'name', op: 'eq', value: 'Contoso', tone: 'danger', scope: 'row' }],
    });
    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('th button')[1]!.click();
    await el.updateComplete;
    const toned = el.shadowRoot!.querySelector('tbody tr[data-tone]');
    expect(toned?.querySelector('td')?.textContent?.trim()).toBe('Contoso');
  });

  it('adds no tone and no tab stop when nothing is declared', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS });
    expect(el.shadowRoot!.querySelector('tr[data-tone], td[data-tone]')).toBeNull();
    expect(el.shadowRoot!.querySelector('tbody tr[tabindex]')).toBeNull();
  });

  it('refuses a rule that names a colour instead of a role', async () => {
    const el = await mount({
      columns: COLUMNS,
      rows: ROWS,
      formatting: [{ key: 'amount', op: 'gt', value: 1, tone: 'bright-red' as never }],
    });
    expect(el.shadowRoot!.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('DataGrid row activation', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  type Activation = { key: string; index: number; trigger: string };

  function activations(el: DataGrid): Activation[] {
    const seen: Activation[] = [];
    el.addEventListener('aui-data-grid-row-activated', (event) => seen.push((event as CustomEvent<Activation>).detail));
    return seen;
  }

  it('activates on click with the row key column, and not on double-click', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, rowActivation: 'click', rowKey: 'ref' });
    const seen = activations(el);
    const row = el.shadowRoot!.querySelectorAll<HTMLElement>('tbody tr')[1]!;
    row.querySelector('td')!.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
    expect(seen).toEqual([{ key: 'A-2', index: 1, trigger: 'pointer' }]);
  });

  it('activates only on double-click when asked, reporting the index without a key', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, rowActivation: 'double-click' });
    const seen = activations(el);
    const row = el.shadowRoot!.querySelectorAll<HTMLElement>('tbody tr')[2]!;
    row.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
    expect(seen).toEqual([{ key: '2', index: 2, trigger: 'pointer' }]);
  });

  it('reports the source row, not the displayed position, after sorting', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, rowActivation: 'click' });
    const seen = activations(el);
    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('th button')[1]!.click();
    await el.updateComplete;
    el.shadowRoot!.querySelectorAll<HTMLElement>('tbody tr')[0]!.click();
    expect(seen[0]?.index).toBe(1);
  });

  it('does not activate when the pick checkbox is pressed', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, rowActivation: 'click', selectable: true });
    const seen = activations(el);
    el.shadowRoot!.querySelector<HTMLInputElement>('tbody input')!.click();
    expect(seen).toHaveLength(0);
  });

  it('gives the body one tab stop that the arrows move and Enter activates', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, rowActivation: 'double-click', rowKey: 'name' });
    const seen = activations(el);
    const rows = () => [...el.shadowRoot!.querySelectorAll<HTMLElement>('tbody tr')];
    expect(rows().map((row) => row.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
    rows()[0]!.focus();
    rows()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await el.updateComplete;
    expect(rows().map((row) => row.getAttribute('tabindex'))).toEqual(['-1', '-1', '0']);
    expect(el.shadowRoot!.activeElement).toBe(rows()[2]);
    rows()[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    await el.updateComplete;
    rows()[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(seen).toEqual([{ key: 'Contoso', index: 1, trigger: 'keyboard' }]);
  });

  it('lets Space pick the focused row when the grid is selectable', async () => {
    const el = await mount({ columns: COLUMNS, rows: ROWS, rowActivation: 'click', selectable: true });
    const picked: number[][] = [];
    el.addEventListener('aui-selection-change', (event) => picked.push((event as CustomEvent<{ indexes: number[] }>).detail.indexes));
    el.shadowRoot!.querySelector<HTMLElement>('tbody tr')!.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(picked).toEqual([[0]]);
  });

  it('declares the activation event and the row and cell parts', () => {
    expect(DataGridEntry.events.RowActivate?.browserName).toBe('aui-data-grid-row-activated');
    expect(DataGridEntry.parts).toEqual(expect.arrayContaining(['row', 'cell']));
  });
});

describe('DataGrid catalog entry', () => {
  it('declares every required state', () => {
    for (const state of REQUIRED_STATES) {
      expect(DataGridEntry.states[state]).toBeDefined();
    }
  });

  it('passes the state voice rules', () => {
    expect(() => assertStateCopy(DataGridEntry.states)).not.toThrow();
  });

  it('describes every prop for the model that generates them', () => {
    for (const [name, schema] of Object.entries(DataGridEntry.props.shape)) {
      expect(schema.description, `prop "${name}"`).toBeTruthy();
    }
  });

  it('offers personalization rather than opting out', () => {
    expect(DataGridEntry.personalization).not.toBeNull();
  });

  it('renders the element the catalog names', () => {
    const rendered = DataGridEntry.render({
      props: { columns: COLUMNS, rows: ROWS, state: 'ready', label: 'Q' },
      children: () => null,
    });
    expect(String((rendered as { strings: string[] }).strings.join(''))).toContain('aui-data-grid');
  });
});
