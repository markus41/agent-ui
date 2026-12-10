import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './schedule-grid.js';
import { SAMPLE_SCHEDULE, ScheduleGridEntry, type Schedule, type ScheduleGrid } from './schedule-grid.js';

async function mount(props: Partial<ScheduleGrid> = {}): Promise<ScheduleGrid> {
  const el = document.createElement('aui-schedule-grid') as ScheduleGrid;
  Object.assign(el, { label: 'Availability for Friday', schedule: structuredClone(SAMPLE_SCHEDULE), ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const $ = (el: ScheduleGrid, selector: string) => el.shadowRoot!.querySelector<HTMLElement>(selector);
const $$ = (el: ScheduleGrid, selector: string) => [...el.shadowRoot!.querySelectorAll<HTMLElement>(selector)];
const cell = (el: ScheduleGrid, row: number, column: number) => $(el, `[data-cell="${row}-${column}"]`)!;
const key = (target: Element, name: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true }));

describe('ScheduleGrid element', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('lays out one row per attendee and one cell per slot, named in words', async () => {
    const el = await mount();
    const grid = $(el, '[role="grid"]')!;
    expect(grid.getAttribute('aria-rowcount')).toBe('4');
    expect(grid.getAttribute('aria-colcount')).toBe('21');
    expect($$(el, '[part="cell"]')).toHaveLength(60);
    expect(cell(el, 0, 2).getAttribute('data-status')).toBe('busy');
    expect(cell(el, 0, 2).getAttribute('aria-label')).toMatch(/^Avery Chen, .+, Busy$/);
    expect(cell(el, 1, 19).getAttribute('aria-label')).toMatch(/Out of office, outside working hours$/);
    expect($$(el, '[part="legend"] li')).toHaveLength(6);
  });

  it('shades slots outside each attendee\'s working hours in the grid time zone', async () => {
    const el = await mount();
    // 15:00Z is 08:00 in Los Angeles: outside Avery's 09:00 start, inside Jordan's 08:00 start.
    expect(cell(el, 0, 0).hasAttribute('data-outside')).toBe(true);
    expect(cell(el, 0, 2).hasAttribute('data-outside')).toBe(false);
    expect(cell(el, 1, 0).hasAttribute('data-outside')).toBe(false);
    expect(cell(el, 2, 0).hasAttribute('data-outside')).toBe(false);
  });

  it('treats an end before the start as an overnight shift', async () => {
    const schedule = structuredClone(SAMPLE_SCHEDULE) as Schedule;
    schedule.attendees[0]!.workingHours = { startMinute: 1_320, endMinute: 540 };
    const el = await mount({ schedule });
    // 08:00 local is inside 22:00-09:00; 09:00 local is outside it.
    expect(cell(el, 0, 0).hasAttribute('data-outside')).toBe(false);
    expect(cell(el, 0, 2).hasAttribute('data-outside')).toBe(true);
  });

  it('offers suggestions with conflicts and confidence, and requests one', async () => {
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-schedule-grid-slot-select-requested', (event) => seen.push((event as CustomEvent).detail));
    const chips = $$(el, '[part="suggestion"]');
    expect(chips.map((chip) => chip.querySelector('.chip-meta')?.textContent)).toEqual(['No conflicts · 90% likely', '1 conflict · 60% likely · Avery is tentative']);
    chips[1]!.click();
    expect(seen).toEqual([{ start: '2026-09-18T18:00:00.000Z', end: '2026-09-18T18:30:00.000Z', suggestionId: 's2' }]);
  });

  it('names both dates on a suggestion that crosses midnight', async () => {
    const schedule = structuredClone(SAMPLE_SCHEDULE) as Schedule;
    schedule.suggestions = [{ id: 'late', start: '2026-09-19T06:30:00Z', end: '2026-09-19T07:30:00Z', conflictCount: 0 }];
    const el = await mount({ schedule });
    const label = $(el, '[part="suggestion"] strong')!.textContent!;
    expect(label).toMatch(/18/);
    expect(label).toMatch(/19/);
  });

  it('marks the host-selected suggestion on the chip and across its grid columns', async () => {
    const el = await mount({ schedule: { ...structuredClone(SAMPLE_SCHEDULE), selectedSuggestionId: 's1' } });
    expect($$(el, '[part="suggestion"]').map((chip) => chip.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    expect($$(el, '[data-selected]').map((node) => node.getAttribute('data-cell'))).toEqual(['0-4', '1-4', '2-4']);
  });

  it('roves one tab stop with the arrow keys and picks a slot with Enter', async () => {
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-schedule-grid-slot-select-requested', (event) => seen.push((event as CustomEvent).detail));
    expect($$(el, '[part="cell"][tabindex="0"]')).toHaveLength(1);
    key(cell(el, 0, 0), 'ArrowRight');
    await el.updateComplete;
    key(cell(el, 0, 1), 'ArrowDown');
    await el.updateComplete;
    key(cell(el, 1, 1), 'PageDown');
    await el.updateComplete;
    expect(cell(el, 1, 3).getAttribute('tabindex')).toBe('0');
    expect($$(el, '[part="cell"][tabindex="0"]')).toHaveLength(1);
    key(cell(el, 1, 3), 'Enter');
    expect(seen).toEqual([{ start: '2026-09-18T16:30:00.000Z', end: '2026-09-18T17:00:00.000Z' }]);
    key(cell(el, 1, 3), 'End');
    await el.updateComplete;
    expect(cell(el, 1, 19).getAttribute('tabindex')).toBe('0');
  });

  it('stays visible but inert offline, and refuses ragged rows', async () => {
    const offline = await mount({ state: 'offline' });
    const seen: unknown[] = [];
    offline.addEventListener('aui-schedule-grid-slot-select-requested', (event) => seen.push(event));
    cell(offline, 0, 0).click();
    $$(offline, '[part="suggestion"]')[0]!.click();
    expect(seen).toHaveLength(0);
    expect(cell(offline, 0, 0).getAttribute('aria-disabled')).toBe('true');
    const ragged = structuredClone(SAMPLE_SCHEDULE) as Schedule;
    ragged.attendees[0]!.availability.pop();
    expect($((await mount({ schedule: ragged })), '.state')?.getAttribute('data-kind')).toBe('error');
    expect($((await mount({ schedule: undefined })), '.state')?.getAttribute('data-kind')).toBe('empty');
  });
});

describe('ScheduleGrid catalog entry', () => {
  it('declares states, described props and its event', () => {
    for (const state of REQUIRED_STATES) expect(ScheduleGridEntry.states[state]).toBeDefined();
    for (const schema of Object.values(ScheduleGridEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(ScheduleGridEntry.events.SlotSelectRequested.browserName).toBe('aui-schedule-grid-slot-select-requested');
  });
});
