import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './transcript-viewer.js';
import {
  TRANSCRIPT_SELECTION_TEXT_LIMIT,
  TranscriptViewerEntry,
  activeTurnIndex,
  formatOffset,
  selectionDetail,
  turnsAreValid,
  type TranscriptTurn,
  type TranscriptViewer,
} from './transcript-viewer.js';

const TURNS: TranscriptTurn[] = [
  { id: 't1', speaker: 'Avery Chen', start: 0, end: 10, text: 'Budget first, then pricing.' },
  { id: 't2', speaker: 'Jordan Patel', start: 10, end: 20, text: 'The budget is approved.' },
  { id: 't3', speaker: 'Jordan Patel', start: 25, text: 'Pricing comes next.' },
];

async function mount(props: Partial<TranscriptViewer> = {}): Promise<TranscriptViewer> {
  const el = document.createElement('aui-transcript-viewer') as TranscriptViewer;
  Object.assign(el, { label: 'Renewal review', turns: TURNS, actions: [{ id: 'task', label: 'Create task' }], ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const $ = (el: TranscriptViewer, selector: string) => el.shadowRoot!.querySelector<HTMLElement>(selector);
const $$ = (el: TranscriptViewer, selector: string) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(selector)];
const key = (target: Element, name: string, shiftKey = false) => target.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey, bubbles: true, composed: true }));

describe('transcript helpers', () => {
  it('finds the playing turn by binary search and leaves gaps unhighlighted', () => {
    expect(activeTurnIndex(TURNS, -1)).toBe(-1);
    expect(activeTurnIndex(TURNS, 0)).toBe(0);
    expect(activeTurnIndex(TURNS, 19.9)).toBe(1);
    expect(activeTurnIndex(TURNS, 22)).toBe(-1);
    expect(activeTurnIndex(TURNS, 9_999)).toBe(2);
  });

  it('maps a turn span in either direction to ids, bounded text and seconds', () => {
    expect(selectionDetail(TURNS, 1, 0)).toEqual({ turnIds: ['t1', 't2'], text: 'Budget first, then pricing.\nThe budget is approved.', start: 0, end: 20 });
    expect(selectionDetail(TURNS, 2, 2, 'Pricing')).toEqual({ turnIds: ['t3'], text: 'Pricing', start: 25, end: 25 });
    expect(selectionDetail(TURNS, 0, 0, 'x'.repeat(10_000)).text).toHaveLength(TRANSCRIPT_SELECTION_TEXT_LIMIT);
  });

  it('refuses duplicate ids and out-of-order turns, and formats offsets', () => {
    expect(turnsAreValid(TURNS)).toBe(true);
    expect(turnsAreValid([TURNS[1]!, TURNS[0]!])).toBe(false);
    expect(turnsAreValid([TURNS[0]!, TURNS[0]!])).toBe(false);
    expect([formatOffset(5), formatOffset(65), formatOffset(3_725)]).toEqual(['0:05', '1:05', '1:02:05']);
  });
});

describe('TranscriptViewer element', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('renders turns in a grid, one avatar per speaker run, one tab stop', async () => {
    const el = await mount();
    expect($(el, '[role="grid"]')?.getAttribute('aria-rowcount')).toBe('3');
    expect($$(el, 'aui-avatar')).toHaveLength(2);
    expect($$(el, '[part="time"]').map((b) => b.textContent)).toEqual(['0:00', '0:10', '0:25']);
    expect($$(el, '[part="time"]').map((b) => b.getAttribute('tabindex'))).toEqual(['0', '-1', '-1']);
  });

  it('highlights the playing turn and skips re-render while it does not change', async () => {
    const el = await mount({ currentTime: 12 });
    expect($(el, '[data-current]')?.getAttribute('data-index')).toBe('1');
    expect($(el, '[data-current]')?.getAttribute('aria-current')).toBe('true');
    const before = $$(el, '[part="turn"]')[1];
    let renders = 0;
    const original = el.render.bind(el);
    el.render = () => { renders += 1; return original(); };
    el.currentTime = 15;
    await el.updateComplete;
    expect(renders).toBe(0);
    el.currentTime = 26;
    await el.updateComplete;
    expect(renders).toBe(1);
    expect($(el, '[data-current]')?.getAttribute('data-index')).toBe('2');
    expect($$(el, '[part="turn"]')[1]).toBe(before);
  });

  it('requests a seek from a timestamp', async () => {
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-transcript-viewer-seek-requested', (event) => seen.push((event as CustomEvent).detail));
    $$(el, '[part="time"]')[2]!.click();
    expect(seen).toEqual([{ seconds: 25, turnId: 't3' }]);
  });

  it('uses the host-focused timestamp for keyboard selection', async () => {
    const el = await mount();
    const timestamp = $$(el, '[part="time"]')[1]!;
    timestamp.focus();
    key(timestamp, ' ');
    await el.updateComplete;
    expect($(el, '[aria-selected="true"]')?.getAttribute('data-index')).toBe('1');
    expect(timestamp.getAttribute('tabindex')).toBe('0');
  });

  it('opens with a host search term highlighted', async () => {
    const el = await mount({ query: 'pricing' });
    expect($$(el, 'mark')).toHaveLength(2);
    expect(($(el, 'input[type="search"]') as HTMLInputElement).value).toBe('pricing');
  });

  it('searches, counts and cycles through matches', async () => {
    const el = await mount();
    const input = $(el, 'input[type="search"]') as HTMLInputElement;
    input.value = 'budget';
    input.dispatchEvent(new Event('input'));
    await el.updateComplete;
    expect($$(el, 'mark')).toHaveLength(2);
    expect($(el, '[part="match-count"]')?.textContent).toBe('1 of 2');
    key(input, 'Enter');
    await el.updateComplete;
    expect($(el, '[part="match-count"]')?.textContent).toBe('2 of 2');
    expect($(el, 'mark[data-current]')?.closest('[data-index]')?.getAttribute('data-index')).toBe('1');
    key(input, 'Enter');
    await el.updateComplete;
    expect($(el, '[part="match-count"]')?.textContent).toBe('1 of 2');
    input.value = 'nothing like this';
    input.dispatchEvent(new Event('input'));
    await el.updateComplete;
    expect($(el, '[part="match-count"]')?.textContent).toBe('No matches');
    expect($(el, '[part="match-next"]')?.hasAttribute('disabled')).toBe(true);
  });

  it('selects turns from the keyboard and applies a host action to the span', async () => {
    const el = await mount();
    const selections: unknown[] = [];
    const actions: unknown[] = [];
    el.addEventListener('aui-transcript-viewer-selection-changed', (event) => selections.push((event as CustomEvent).detail));
    el.addEventListener('aui-transcript-viewer-action-requested', (event) => actions.push((event as CustomEvent).detail));
    const first = $$(el, '[part="time"]')[0]!;
    key(first, ' ');
    await el.updateComplete;
    key($$(el, '[part="time"]')[0]!, 'ArrowDown', true);
    await el.updateComplete;
    expect(selections.at(-1)).toMatchObject({ turnIds: ['t1', 't2'], start: 0, end: 20 });
    expect($$(el, '[aria-selected="true"]')).toHaveLength(2);
    expect($$(el, '[part="time"]').map((b) => b.getAttribute('tabindex'))).toEqual(['-1', '0', '-1']);
    $(el, '[part="action"]')!.click();
    expect(actions).toEqual([{ actionId: 'task', turnIds: ['t1', 't2'], text: 'Budget first, then pricing.\nThe budget is approved.', start: 0, end: 20 }]);
    key($$(el, '[part="time"]')[1]!, 'Escape');
    await el.updateComplete;
    expect($$(el, '[aria-selected="true"]')).toHaveLength(0);
    expect(($(el, '[part="action"]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('lets a host arrive without a label, but never renders malformed turns', async () => {
    const loading = await mount({ label: '', state: 'loading' });
    expect($(loading, '[part~="state"]')?.getAttribute('data-kind')).toBe('loading');
    const ready = await mount({ label: '   ' });
    expect($(ready, '[part~="state"]')?.getAttribute('data-kind')).toBe('error');
    const broken = await mount({ label: '', state: 'loading', turns: [{ id: 't1' }] as never });
    expect($(broken, '[part~="state"]')?.getAttribute('data-kind')).toBe('error');
  });

  it('reads trimmed ids and speakers from the schema, not the raw prop', async () => {
    const el = await mount({ turns: [{ ...TURNS[0]!, id: ' t1 ', speaker: ' Avery Chen ' }, { ...TURNS[1]!, speaker: 'Avery Chen' }] });
    const seeks: unknown[] = [];
    el.addEventListener('aui-transcript-viewer-seek-requested', (event) => seeks.push((event as CustomEvent).detail));
    $$(el, '[part="time"]')[0]!.click();
    expect(seeks).toEqual([{ seconds: 0, turnId: 't1' }]);
    expect($$(el, 'aui-avatar')).toHaveLength(1);
  });

  it('hands focus back to the grid when the selection is cleared by its button', async () => {
    const el = await mount();
    key($$(el, '[part="time"]')[0]!, ' ');
    await el.updateComplete;
    const clear = $(el, '[part="clear-selection"]') as HTMLButtonElement;
    clear.focus();
    clear.click();
    await el.updateComplete;
    await el.updateComplete;
    expect(clear.disabled).toBe(true);
    expect(el.shadowRoot!.activeElement).toBe($$(el, '[part="time"]')[0]);
  });

  it('turns a malformed turns array into the error state instead of throwing', async () => {
    const el = await mount({ currentTime: 5 });
    el.turns = [null, 7] as unknown as TranscriptTurn[];
    await el.updateComplete;
    expect($(el, '.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('turns malformed host actions into the error state instead of throwing', async () => {
    const el = await mount({ actions: [null] as unknown as [] });
    expect($(el, '.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('keeps turns readable but inert when disabled, and reports malformed input as an error', async () => {
    const el = await mount({ disabled: true });
    const seen: unknown[] = [];
    el.addEventListener('aui-transcript-viewer-seek-requested', (event) => seen.push(event));
    $$(el, '[part="time"]')[0]!.click();
    expect(seen).toHaveLength(0);
    expect($(el, '.state')).toBeNull();
    expect($((await mount({ turns: [TURNS[1]!, TURNS[0]!] })), '.state')?.getAttribute('data-kind')).toBe('error');
    expect($((await mount({ turns: [] })), '.state')?.getAttribute('data-kind')).toBe('empty');
    expect($((await mount({ state: 'offline' })), '.notice')?.getAttribute('data-kind')).toBe('offline');
  });
});

describe('TranscriptViewer catalog entry', () => {
  it('declares states, described props and namespaced events', () => {
    for (const state of REQUIRED_STATES) expect(TranscriptViewerEntry.states[state]).toBeDefined();
    for (const schema of Object.values(TranscriptViewerEntry.props.shape)) expect(schema.description).toBeTruthy();
    for (const event of Object.values(TranscriptViewerEntry.events)) expect(event.browserName.startsWith('aui-transcript-viewer-')).toBe(true);
  });
});
