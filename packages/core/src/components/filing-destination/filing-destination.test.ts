import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import '../tree-view/tree-view.js';
import '../text-input/text-input.js';
import '../select/select.js';
import '../radio-group/radio-group.js';
import './filing-destination.js';
import { FilingDestinationEntry, type FilingDestination } from './filing-destination.js';

const LOCATIONS = [
  { key: 'site', label: 'Operations', kind: 'site' as const },
  { key: 'lib', parentKey: 'site', label: 'Documents', kind: 'library' as const },
  { key: 'contracts', parentKey: 'lib', label: 'Contracts', kind: 'folder' as const, hasChildren: true },
  { key: 'hr', parentKey: 'lib', label: 'HR', kind: 'folder' as const, disabled: true, disabledReason: 'Read only' },
];
const FIELDS = [
  { key: 'type', label: 'Document type', kind: 'choice' as const, required: true, options: [{ value: 'contract', label: 'Contract' }] },
  { key: 'expires', label: 'Expires on', kind: 'date' as const },
];

async function mount(props: Partial<FilingDestination> = {}): Promise<FilingDestination> {
  const el = document.createElement('aui-filing-destination') as FilingDestination;
  Object.assign(el, {
    label: 'File document', locations: LOCATIONS, expandedKeys: ['site', 'lib'], locationKey: 'contracts',
    name: 'Agreement.pdf', nameStatus: 'available', fields: FIELDS, values: { type: 'contract' }, ...props,
  });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const confirm = (el: FilingDestination) => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="confirm-button"]')!;
const blocker = (el: FilingDestination) => el.shadowRoot!.querySelector('[part="blocker"]')?.textContent ?? '';
const summary = (el: FilingDestination) => [...el.shadowRoot!.querySelectorAll('dd')].map((node) => node.textContent);

describe('FilingDestination element', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('composes the tree and summarises location path, name, and metadata', async () => {
    const el = await mount();
    const tree = el.shadowRoot!.querySelector('aui-tree-view') as HTMLElement & { selectedKeys: string[] };
    expect(tree.selectedKeys).toEqual(['contracts']);
    expect(summary(el)).toEqual(['Operations › Documents › Contracts', 'Agreement.pdf', '1 / 2']);
    expect(confirm(el).disabled).toBe(false);
  });

  it('re-emits tree intent under its own names and does not leak the inner events', async () => {
    const el = await mount();
    const events: [string, unknown][] = [];
    for (const name of ['aui-filing-destination-location-select-requested', 'aui-filing-destination-location-expand-requested', 'aui-tree-view-selection-changed', 'aui-tree-view-expand-changed']) document.body.addEventListener(name, (event) => events.push([name, (event as CustomEvent).detail]));
    const tree = el.shadowRoot!.querySelector('aui-tree-view')!;
    tree.dispatchEvent(new CustomEvent('aui-tree-view-selection-changed', { detail: { key: 'lib', selectedKeys: ['lib'] }, bubbles: true, composed: true }));
    tree.dispatchEvent(new CustomEvent('aui-tree-view-expand-changed', { detail: { key: 'contracts', expanded: true, loadChildren: true }, bubbles: true, composed: true }));
    expect(events).toEqual([
      ['aui-filing-destination-location-select-requested', { locationKey: 'lib' }],
      ['aui-filing-destination-location-expand-requested', { key: 'contracts', expanded: true, loadChildren: true }],
    ]);
  });

  it('asks for a name check and a conflict choice, and names what blocks confirm', async () => {
    const el = await mount({ nameStatus: 'exists', suggestedName: 'Agreement (2).pdf' });
    const events: [string, unknown][] = [];
    for (const name of ['aui-filing-destination-name-change-requested', 'aui-filing-destination-conflict-choice-requested']) el.addEventListener(name, (event) => events.push([name, (event as CustomEvent).detail]));
    expect(el.shadowRoot!.querySelector('[part="name-status"]')?.textContent).toBe('A file with this name already exists here.');
    expect(confirm(el).disabled).toBe(true);
    expect(blocker(el)).toBe('Choose what to do with the existing file.');
    const radios = el.shadowRoot!.querySelector('aui-radio-group') as HTMLElement & { options: { value: string; disabled?: boolean }[]; updateComplete: Promise<unknown> };
    expect(radios.options.find((option) => option.value === 'overwrite')?.disabled).toBe(true);
    await radios.updateComplete;
    expect(radios.shadowRoot?.querySelector('.state[data-kind="error"]')).toBeNull();
    expect(radios.getAttribute('name')).toBe('filing-conflict');
    radios.dispatchEvent(new CustomEvent('aui-radio-changed', { detail: { value: 'rename' }, bubbles: true, composed: true }));
    el.shadowRoot!.querySelector('aui-text-input')!.dispatchEvent(new CustomEvent('aui-input-changed', { detail: { value: 'New.pdf' }, bubbles: true, composed: true }));
    expect(events).toEqual([['aui-filing-destination-conflict-choice-requested', { resolution: 'rename' }], ['aui-filing-destination-name-change-requested', { name: 'New.pdf' }]]);

    el.conflictResolution = 'rename';
    await el.updateComplete;
    expect(summary(el)[1]).toBe('Agreement (2).pdf');
    const confirmed: unknown[] = [];
    el.addEventListener('aui-filing-destination-confirm-requested', (event) => confirmed.push((event as CustomEvent).detail));
    confirm(el).click();
    expect(confirmed).toEqual([{ locationKey: 'contracts', name: 'Agreement (2).pdf', conflictResolution: 'rename', values: { type: 'contract' } }]);
  });

  it('renders metadata fields with catalog controls and requires required ones', async () => {
    const el = await mount({ values: {} });
    expect(el.shadowRoot!.querySelector('[data-kind="choice"] aui-select')).not.toBeNull();
    expect(el.shadowRoot!.querySelector('[data-kind="date"] aui-text-input')).not.toBeNull();
    expect(blocker(el)).toBe('Fill in Document type.');
    const events: unknown[] = [];
    el.addEventListener('aui-filing-destination-field-change-requested', (event) => events.push((event as CustomEvent).detail));
    el.shadowRoot!.querySelector('[data-kind="choice"] aui-select')!.dispatchEvent(new CustomEvent('aui-select-changed', { detail: { value: 'contract' }, bubbles: true, composed: true }));
    expect(events).toEqual([{ key: 'type', value: 'contract' }]);
  });

  it('keeps an unset required number blank, requests typed numbers, and accepts 0', async () => {
    const fields = [{ key: 'count', label: 'Page count', kind: 'number' as const, required: true }];
    const el = await mount({ fields, values: {} });
    const input = el.shadowRoot!.querySelector('[data-kind="number"] aui-text-input') as HTMLElement & { value: string };
    expect(input.value).toBe('');
    expect(blocker(el)).toBe('Fill in Page count.');
    const events: unknown[] = [];
    el.addEventListener('aui-filing-destination-field-change-requested', (event) => events.push((event as CustomEvent).detail));
    input.dispatchEvent(new CustomEvent('aui-input-changed', { detail: { value: 'abc' }, bubbles: true, composed: true }));
    input.dispatchEvent(new CustomEvent('aui-input-changed', { detail: { value: '12' }, bubbles: true, composed: true }));
    expect(events).toEqual([{ key: 'count', value: 12 }]);
    const zero = await mount({ fields, values: { count: 0 } });
    expect((zero.shadowRoot!.querySelector('[data-kind="number"] aui-text-input') as HTMLElement & { value: string }).value).toBe('0');
    expect(blocker(zero)).toBe('');
  });

  it('asks to unset a number when its box is cleared, and offers a blank choice again after a pick', async () => {
    const fields = [
      { key: 'count', label: 'Page count', kind: 'number' as const },
      { key: 'type', label: 'Document type', kind: 'choice' as const, options: [{ value: 'contract', label: 'Contract' }] },
    ];
    const el = await mount({ fields, values: { count: 12, type: 'contract' } });
    const events: unknown[] = [];
    el.addEventListener('aui-filing-destination-field-change-requested', (event) => events.push((event as CustomEvent).detail));
    el.shadowRoot!.querySelector('[data-kind="number"] aui-text-input')!.dispatchEvent(new CustomEvent('aui-input-changed', { detail: { value: '  ' }, bubbles: true, composed: true }));
    const select = el.shadowRoot!.querySelector('[data-kind="choice"] aui-select') as HTMLElement & { options: { value: string; label: string }[] };
    expect(select.options.map((option) => option.value)).toEqual(['', 'contract']);
    expect(select.options[0]!.label).toBe('Not chosen');
    select.dispatchEvent(new CustomEvent('aui-select-changed', { detail: { value: '' }, bubbles: true, composed: true }));
    expect(events).toEqual([{ key: 'count', value: null }, { key: 'type', value: '' }]);
  });

  it('blocks confirm on a value that does not fit its field, and confirms only values that do', async () => {
    const fields = [
      { key: 'type', label: 'Document type', kind: 'choice' as const, required: true, options: [{ value: 'contract', label: 'Contract' }] },
      { key: 'count', label: 'Page count', kind: 'number' as const },
      { key: 'signed', label: 'Signed', kind: 'boolean' as const },
    ];
    const wrongChoice = await mount({ fields, values: { type: 'bogus' } });
    expect(blocker(wrongChoice)).toBe('Check Document type.');
    expect(confirm(wrongChoice).disabled).toBe(true);
    const wrongNumber = await mount({ fields, values: { type: 'contract', count: '12' as never } });
    expect(blocker(wrongNumber)).toBe('Check Page count.');
    const el = await mount({ fields, values: { type: 'contract', count: 3, signed: true, stray: 'x' } as never });
    expect(blocker(el)).toBe('');
    const confirmed: unknown[] = [];
    el.addEventListener('aui-filing-destination-confirm-requested', (event) => confirmed.push((event as CustomEvent).detail));
    confirm(el).click();
    expect(confirmed).toEqual([{ locationKey: 'contracts', name: 'Agreement.pdf', conflictResolution: '', values: { type: 'contract', count: 3, signed: true } }]);
  });

  it('blocks confirm without a usable location or finished check', async () => {
    expect(blocker(await mount({ locationKey: '' }))).toBe('Choose a location.');
    expect(blocker(await mount({ locationKey: 'hr' }))).toBe('Choose a location.');
    expect(blocker(await mount({ nameStatus: 'checking' }))).toBe('Wait for the name check.');
    const bogus = await mount({ nameStatus: 'bogus' as never });
    expect(blocker(bogus)).toBe('Wait for the name check.');
    expect(confirm(bogus).disabled).toBe(true);
    const noFields = await mount({ fields: 'nope' as never });
    expect(confirm(noFields).disabled).toBe(false);
    expect(summary(noFields)).toEqual(['Operations › Documents › Contracts', 'Agreement.pdf']);
  });

  it('refuses requests unless ready and uses honest fallbacks', async () => {
    const offline = await mount({ state: 'offline' });
    expect(confirm(offline).disabled).toBe(true);
    expect(offline.shadowRoot!.querySelector('.state')?.getAttribute('data-kind')).toBe('offline');
    expect((await mount({ locations: [], locationKey: '' })).shadowRoot!.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    expect((await mount({ locationKey: 'missing' })).shadowRoot!.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('FilingDestination catalog entry', () => {
  it('declares states, described props, and the required events', () => {
    for (const state of REQUIRED_STATES) expect(FilingDestinationEntry.states[state]).toBeDefined();
    for (const schema of Object.values(FilingDestinationEntry.props.shape)) expect(schema.description).toBeTruthy();
    const names = Object.values(FilingDestinationEntry.events).map((event) => event.browserName);
    expect(names).toContain('aui-filing-destination-location-select-requested');
    expect(names).toContain('aui-filing-destination-confirm-requested');
  });
});
