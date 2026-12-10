// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './item-selector.js';
import { ItemSelectorEntry, type ItemSelector, type ItemSelectorOption } from './item-selector.js';

const ITEMS: readonly ItemSelectorOption[] = [
  { key: 'evt-1', label: 'Weekly sync', detail: 'Thursday at 2:00 PM' },
  { key: 'evt-2', label: 'Client renewal review' },
  { key: 'evt-3', label: 'All-hands', disabled: true },
];

async function mount(props: Partial<ItemSelector> = {}): Promise<ItemSelector> {
  const el = document.createElement('aui-item-selector') as ItemSelector;
  Object.assign(el, { label: 'Choose meetings', items: ITEMS, selectedKeys: [], ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('ItemSelector', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('declares all five states plus ready', () => {
    for (const state of REQUIRED_STATES) {
      expect(ItemSelectorEntry.states[state]).toBeDefined();
    }
    expect(ItemSelectorEntry.states.ready).toBeDefined();
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(ItemSelectorEntry.props.shape)) {
      expect((schema as { description?: string }).description).toBeTruthy();
    }
  });

  it('declares an explicit personalization decision', () => {
    expect(ItemSelectorEntry.personalization).toBeNull();
  });

  it('shows the exact selected count and per-item selection state from selectedKeys alone', async () => {
    const el = await mount({ selectedKeys: ['evt-1'] });
    expect(el.shadowRoot?.querySelector('[part="count"]')?.textContent).toContain('1 of 3');
    const checkboxes = el.shadowRoot?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect(checkboxes?.[0]?.checked).toBe(true);
    expect(checkboxes?.[1]?.checked).toBe(false);
  });

  it('ignores a selected key the host offered that is not among the known items', async () => {
    const el = await mount({ selectedKeys: ['evt-1', 'not-a-real-key'] });
    expect(el.shadowRoot?.querySelector('[part="count"]')?.textContent).toContain('1 of 3');
  });

  it('requests a toggle with the opaque key and the intended inclusion, and never mutates selectedKeys itself', async () => {
    const el = await mount({ selectedKeys: [] });
    const seen: unknown[] = [];
    el.addEventListener('aui-item-selector-toggle-requested', (event) => seen.push((event as CustomEvent).detail));
    const checkbox = el.shadowRoot?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[0]!;
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change'));
    expect(seen).toEqual([{ key: 'evt-1', included: true }]);
    expect(el.selectedKeys).toEqual([]);
  });

  it('never toggles a disabled item', async () => {
    const el = await mount({ selectedKeys: [] });
    const seen: unknown[] = [];
    el.addEventListener('aui-item-selector-toggle-requested', (event) => seen.push((event as CustomEvent).detail));
    const disabledCheckbox = el.shadowRoot?.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[2]!;
    expect(disabledCheckbox.disabled).toBe(true);
  });

  it('requests select-all and clear as their own actions, without computing the next selection locally', async () => {
    const el = await mount({ selectedKeys: [] });
    const allSeen: unknown[] = [];
    const clearSeen: unknown[] = [];
    el.addEventListener('aui-item-selector-select-all-requested', (event) => allSeen.push((event as CustomEvent).detail));
    el.addEventListener('aui-item-selector-clear-requested', (event) => clearSeen.push((event as CustomEvent).detail));
    el.shadowRoot?.querySelector<HTMLButtonElement>('[part="select-all"]')?.click();
    expect(allSeen).toEqual([{}]);
    expect(el.selectedKeys).toEqual([]);

    const withSelection = await mount({ selectedKeys: ['evt-1'] });
    withSelection.addEventListener('aui-item-selector-clear-requested', (event) => clearSeen.push((event as CustomEvent).detail));
    withSelection.shadowRoot?.querySelector<HTMLButtonElement>('[part="clear"]')?.click();
    expect(clearSeen).toEqual([{}]);
  });

  it('disables clear when nothing is selected and select-all once every enabled item is selected', async () => {
    const empty = await mount({ selectedKeys: [] });
    expect(empty.shadowRoot?.querySelector<HTMLButtonElement>('[part="clear"]')?.disabled).toBe(true);

    // evt-3 is disabled, so selecting both enabled items is "all available".
    const full = await mount({ selectedKeys: ['evt-1', 'evt-2'] });
    expect(full.shadowRoot?.querySelector<HTMLButtonElement>('[part="select-all"]')?.disabled).toBe(true);
  });

  it('renders empty when the host offers no items, distinct from an authoring error', async () => {
    const el = await mount({ items: [] });
    expect(el.shadowRoot?.querySelector('[part="state"]')?.getAttribute('data-kind')).toBe('empty');
  });

  it('renders an error state for duplicate or blank item keys rather than a broken list', async () => {
    const duplicate = await mount({ items: [{ key: 'x', label: 'One' }, { key: 'x', label: 'Two' }] });
    expect(duplicate.shadowRoot?.querySelector('[part="state"]')?.getAttribute('data-kind')).toBe('error');

    const blank = await mount({ items: [{ key: '', label: 'One' }] });
    expect(blank.shadowRoot?.querySelector('[part="state"]')?.getAttribute('data-kind')).toBe('error');
  });

  it('renders an error state when the accessible label is blank', async () => {
    const el = await mount({ label: '' });
    expect(el.shadowRoot?.querySelector('[part="state"]')?.getAttribute('data-kind')).toBe('error');
  });

  it('disables every control, without dispatching, when the host disables the whole selector', async () => {
    const el = await mount({ disabled: true, selectedKeys: ['evt-1'] });
    const seen: unknown[] = [];
    el.addEventListener('aui-item-selector-toggle-requested', (event) => seen.push(event));
    el.addEventListener('aui-item-selector-clear-requested', (event) => seen.push(event));
    el.shadowRoot?.querySelector<HTMLButtonElement>('[part="clear"]')?.click();
    const checkbox = el.shadowRoot?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(checkbox?.disabled).toBe(true);
    expect(seen).toEqual([]);
  });

  it('shows the label as a visible legend, not only an accessible name', async () => {
    const el = await mount({ label: 'Choose meetings' });
    expect(el.shadowRoot?.querySelector('legend')?.textContent).toBe('Choose meetings');
  });

  it('keeps the list visible while offline, with every control disabled', async () => {
    const el = await mount({ state: 'offline', selectedKeys: ['evt-1'] });
    expect(el.shadowRoot?.querySelector('.label')?.textContent).toBe('Weekly sync');
    const checkbox = el.shadowRoot?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(checkbox?.disabled).toBe(true);
  });

  it('reserves the ready box while streaming: prior content stays visible under the live indicator', async () => {
    const el = await mount({ state: 'streaming', selectedKeys: ['evt-1'] });
    const keep = el.shadowRoot?.querySelector('.state-keep');
    expect(keep).not.toBeNull();
    expect(keep?.getAttribute('data-kind')).toBe('streaming');
    expect(el.shadowRoot?.querySelector('.state-keep-content .label')?.textContent).toBe('Weekly sync');
  });
});
