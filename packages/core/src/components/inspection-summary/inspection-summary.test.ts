import { beforeEach, describe, expect, it } from 'vitest';
import './inspection-summary.js';
import {
  InspectionSummaryEntry,
  type CountItem,
  type InspectionSummary,
  type WorksheetItem,
} from './inspection-summary.js';

const TABULAR_COUNTS: CountItem[] = [
  { id: 'sheets', label: 'Worksheets', value: 3 },
  { id: 'formulas', label: 'Formula cells', value: 214 },
];

const BOUNDED_WORKSHEET: WorksheetItem = {
  name: 'Summary',
  position: 0,
  visibility: 'visible',
  totalRows: 4_812,
  totalColumns: 6,
  headers: ['Region', 'Q1', 'Q2'],
  sampleRows: [
    ['West', '120,400', '131,900'],
    ['East', '98,700', '101,300'],
  ],
};

async function mount(props: Partial<InspectionSummary> = {}): Promise<InspectionSummary> {
  const el = document.createElement('aui-inspection-summary') as InspectionSummary;
  Object.assign(
    el,
    {
      label: 'Q3-budget.xlsx',
      kind: 'tabular',
      readOutcome: 'complete',
      counts: TABULAR_COUNTS,
      previewLines: [],
      warnings: [],
      worksheets: [],
    },
    props,
  );
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function stateKind(el: InspectionSummary): string | null {
  return el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind') ?? null;
}

describe('InspectionSummary element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders the document kind and a complete-read outcome, with its counts', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('.kind')?.textContent).toBe('Spreadsheet or delimited data');
    expect(el.shadowRoot?.querySelector('.outcome .mark-word')?.textContent).toBe('Read completely');
    const labels = [...(el.shadowRoot?.querySelectorAll('.count-label') ?? [])].map((n) => n.textContent);
    expect(labels).toEqual(['Worksheets', 'Formula cells']);
    expect(stateKind(el)).toBeNull(); // ready: no designed state block, the content renders directly
  });

  it('renders a null count as "Not measured", never as zero', async () => {
    const el = await mount({ counts: [{ id: 'tables', label: 'Tables', value: null }] });
    expect(el.shadowRoot?.querySelector('.count-value')?.textContent?.trim()).toBe('Not measured');
  });

  // --- The load-bearing case: a bounded, truncated read is a correct designed
  // rendering, not the component's error state. ---
  it('renders a bounded read with its truncation numbers, and stays in the ready state', async () => {
    const el = await mount({
      readOutcome: 'bounded',
      warnings: ['previewTruncated'],
      previewLines: ['line one', 'line two'],
      worksheets: [BOUNDED_WORKSHEET],
    });

    // Not the error state: a bounded read is honest content, not a failure.
    expect(stateKind(el)).toBeNull();
    expect(el.shadowRoot?.querySelector('.outcome .mark-word')?.textContent).toBe('Read up to a bound');

    // The preview names exactly how much of the file was shown and says the
    // rest was not read — it does not claim the file was fully captured.
    const previewNote = el.shadowRoot?.querySelector('.preview .note')?.textContent ?? '';
    expect(previewNote).toContain('Showing the first 2 lines');
    expect(previewNote).toContain('not read');

    // The worksheet says "20 of 4,812" style truncation, derived from the
    // sampled row count against the host-reported total — not hidden.
    const worksheetNote = el.shadowRoot?.querySelector('.worksheet .note')?.textContent ?? '';
    expect(worksheetNote).toContain('Showing 2 of 4812 rows');
    expect(worksheetNote).toContain('Showing 3 of 6 columns');

    // The warning is carried in words, not only in a colour.
    const warningWord = el.shadowRoot?.querySelector('.warning .mark-word')?.textContent;
    const warningDetail = el.shadowRoot?.querySelector('.warning-detail')?.textContent;
    expect(warningWord).toBe('Preview cut off');
    expect(warningDetail).toMatch(/not read/i);
  });

  it('does not add a truncation note when the sample already covers everything reported', async () => {
    const el = await mount({
      readOutcome: 'complete',
      worksheets: [{ ...BOUNDED_WORKSHEET, totalRows: 2, totalColumns: 3 }],
    });
    expect(el.shadowRoot?.querySelector('.worksheet .note')).toBeNull();
  });

  // --- "Could not read" is the third correct rendering, distinct from bounded
  // and from the generic error state. ---
  it('renders an unreadable outcome with its reason, and no inspection content', async () => {
    const el = await mount({
      readOutcome: 'unreadable',
      unreadableReason: 'Password-protected file',
      counts: [],
    });
    expect(stateKind(el)).toBeNull();
    expect(el.shadowRoot?.querySelector('.outcome .mark-word')?.textContent).toBe('Could not read');
    expect(el.shadowRoot?.querySelector('.reason')?.textContent).toBe('Password-protected file');
    expect(el.shadowRoot?.querySelector('.counts')).toBeNull();
    expect(el.shadowRoot?.querySelector('.worksheets')).toBeNull();
  });

  it('says nothing was found when a completed read produced no content', async () => {
    const el = await mount({ readOutcome: 'complete', counts: [] });
    expect(el.shadowRoot?.querySelector('.none')?.textContent).toContain('nothing to summarize');
  });

  it('rejects an unreadable outcome given with no reason', async () => {
    const el = await mount({ readOutcome: 'unreadable', unreadableReason: '', counts: [] });
    expect(stateKind(el)).toBe('error');
  });

  it('rejects a missing or unrecognised kind, outcome, or blank label', async () => {
    expect(stateKind(await mount({ kind: '' as InspectionSummary['kind'] }))).toBe('error');
    expect(stateKind(await mount({ kind: 'spreadsheet' as InspectionSummary['kind'] }))).toBe('error');
    expect(stateKind(await mount({ readOutcome: 'partial' as InspectionSummary['readOutcome'] }))).toBe('error');
    expect(stateKind(await mount({ label: '   ' }))).toBe('error');
  });

  it('rejects duplicate count ids, duplicate worksheet names, and duplicate worksheet positions', async () => {
    expect(stateKind(await mount({ counts: [TABULAR_COUNTS[0]!, TABULAR_COUNTS[0]!] }))).toBe('error');
    expect(
      stateKind(
        await mount({
          worksheets: [BOUNDED_WORKSHEET, { ...BOUNDED_WORKSHEET, position: 1 }],
        }),
      ),
    ).toBe('error');
    expect(
      stateKind(
        await mount({
          worksheets: [BOUNDED_WORKSHEET, { ...BOUNDED_WORKSHEET, name: 'Detail' }],
        }),
      ),
    ).toBe('error');
  });

  it('rejects a malformed warning list', async () => {
    expect(stateKind(await mount({ warnings: ['notARealWarning'] as unknown as InspectionSummary['warnings'] }))).toBe(
      'error',
    );
    expect(stateKind(await mount({ warnings: ['previewTruncated', 'previewTruncated'] }))).toBe('error');
  });

  it('renders the designed loading/streaming/offline/empty states via the shared state block', async () => {
    for (const state of ['loading', 'streaming', 'offline', 'empty'] as const) {
      const el = await mount({ state });
      expect(stateKind(el)).toBe(state);
    }
  });

  it('draws a layout-shaped silhouette while loading, with no readable text in it', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-row').length).toBe(2);
    expect(skeleton?.querySelector('.sk-block')).not.toBeNull();
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the last inspection received when offline and marks it stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.kind')).not.toBeNull();
    const block = el.shadowRoot?.querySelector('.state');
    expect(block?.getAttribute('data-kind')).toBe('offline');
    expect(block?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });

  it('keeps the inspection on screen while streaming, under the live indicator', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.kind')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('streaming');
  });

  it('gives the root region an accessible name from label', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('.root')?.getAttribute('aria-label')).toBe('Q3-budget.xlsx');
  });

  it('declares every prop with a description, and a null personalization schema', () => {
    for (const [key, schema] of Object.entries(InspectionSummaryEntry.props.shape)) {
      expect(schema.description, `${key} needs a .describe()`).toBeTruthy();
    }
    expect(InspectionSummaryEntry.personalization).toBeNull();
  });
});
