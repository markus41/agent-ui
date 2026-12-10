import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext } from '../../localization.js';
import './command-palette.js';
import {
  CommandPaletteEntry,
  fuzzyMatch,
  type CommandPalette,
  type CommandPaletteGroup,
} from './command-palette.js';

const GROUPS: CommandPaletteGroup[] = [
  {
    id: 'projects',
    label: 'Projects',
    items: [
      { id: 'p-launch', label: 'Launch readiness', description: 'Project' },
      { id: 'p-audit', label: 'Quarterly audit', keywords: ['finance review'] },
    ],
  },
  {
    id: 'people',
    label: 'People',
    items: [{ id: 'u-ada', label: 'Ada Lovelace' }],
  },
  {
    id: 'actions',
    label: 'Actions',
    items: [
      { id: 'a-new', label: 'New task', shortcut: 'Ctrl+N' },
      { id: 'a-off', label: 'Archive plan', disabled: true },
    ],
  },
];

async function mount(props: Partial<CommandPalette> = {}): Promise<CommandPalette> {
  const el = document.createElement('aui-command-palette') as CommandPalette;
  Object.assign(el, { open: true, label: 'Search and commands', groups: GROUPS, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

const $ = <T extends Element = HTMLElement>(el: CommandPalette, selector: string) =>
  el.shadowRoot!.querySelector<T>(selector);
const $$ = <T extends Element = HTMLElement>(el: CommandPalette, selector: string) =>
  [...el.shadowRoot!.querySelectorAll<T>(selector)];

async function key(el: CommandPalette, name: string): Promise<void> {
  $(el, 'input')!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  await el.updateComplete;
}

async function type(el: CommandPalette, text: string): Promise<void> {
  const input = $<HTMLInputElement>(el, 'input')!;
  input.value = text;
  input.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await el.updateComplete;
}

describe('fuzzyMatch', () => {
  it('prefers a contiguous hit and returns its span', () => {
    expect(fuzzyMatch('read', 'Launch readiness')).toEqual({ score: expect.any(Number), ranges: [[7, 11]] });
  });

  it('matches scattered characters in order, merging adjacent ones', () => {
    expect(fuzzyMatch('lrd', 'Launch readiness')?.ranges).toEqual([[0, 1], [7, 8], [10, 11]]);
    expect(fuzzyMatch('lare', 'Launch readiness')?.ranges).toEqual([[0, 2], [7, 9]]);
  });

  it('returns null when the characters are not all present in order', () => {
    expect(fuzzyMatch('zz', 'Launch readiness')).toBeNull();
    expect(fuzzyMatch('sl', 'Launch readiness')).toBeNull();
  });

  it('ranks a word-start hit above a mid-word hit, and an exact label highest', () => {
    const start = fuzzyMatch('rea', 'Launch readiness')!.score;
    const middle = fuzzyMatch('rea', 'Unready areas')!.score;
    expect(start).toBeGreaterThan(middle);
    expect(fuzzyMatch('new task', 'New task')!.score).toBeGreaterThan(fuzzyMatch('new task', 'New tasks')!.score);
  });

  it('spans a whole astral character and never splits a surrogate pair', () => {
    expect(fuzzyMatch('a😀b', 'x a😀b')?.ranges).toEqual([[2, 6]]);
    expect(fuzzyMatch('😀b', 'a 😀 b')?.ranges).toEqual([[2, 4], [5, 6]]);
  });

  it('matches without folding when lower-casing would shift indexes', () => {
    expect(fuzzyMatch('İst', 'İstanbul')?.ranges).toEqual([[0, 3]]);
  });

  it('treats an empty query as matching everything without spans', () => {
    expect(fuzzyMatch('  ', 'Anything')).toEqual({ score: 0, ranges: [] });
  });
});

describe('CommandPalette combobox', () => {
  beforeEach(() => {
    clearLocaleContext(document);
    document.body.innerHTML = '';
  });

  it('wires the WAI-ARIA combobox to its listbox, groups and options', async () => {
    const el = await mount();
    const input = $(el, 'input')!;
    expect(input.getAttribute('role')).toBe('combobox');
    expect(input.getAttribute('aria-autocomplete')).toBe('list');
    expect(input.getAttribute('aria-controls')).toBe('results');
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect($(el, '#results')?.getAttribute('role')).toBe('listbox');
    const groups = $$(el, '[role="group"]');
    expect(groups.map((group) => $(el, `#${group.getAttribute('aria-labelledby')}`)?.textContent)).toEqual(['Projects', 'People', 'Actions']);
    expect($$(el, '[role="option"]')).toHaveLength(5);
    expect($(el, 'dialog')?.getAttribute('aria-label')).toBe('Search and commands');
  });

  it('moves the active option with the arrows, skipping disabled items and wrapping', async () => {
    const el = await mount();
    const input = $(el, 'input')!;
    expect(input.hasAttribute('aria-activedescendant')).toBe(false);
    await key(el, 'ArrowDown');
    const first = input.getAttribute('aria-activedescendant')!;
    expect($(el, `#${first}`)?.textContent).toContain('Launch readiness');
    expect($(el, `#${first}`)?.getAttribute('aria-selected')).toBe('true');
    await key(el, 'ArrowUp');
    expect($(el, `#${input.getAttribute('aria-activedescendant')}`)?.textContent).toContain('New task');
    await key(el, 'ArrowDown');
    expect(input.getAttribute('aria-activedescendant')).toBe(first);
  });

  it('chooses the active option with Enter and reports its id, group and query', async () => {
    const el = await mount();
    const chosen: unknown[] = [];
    el.addEventListener('aui-command-palette-command-selected', (event) => chosen.push((event as CustomEvent).detail));
    await key(el, 'ArrowDown');
    await key(el, 'ArrowDown');
    await key(el, 'Enter');
    expect(chosen).toEqual([{ id: 'p-audit', group: 'projects', query: '' }]);
  });

  it('chooses by pointer, but never a disabled option', async () => {
    const el = await mount();
    const chosen: string[] = [];
    el.addEventListener('aui-command-palette-command-selected', (event) => chosen.push((event as CustomEvent<{ id: string }>).detail.id));
    const options = $$(el, '[role="option"]');
    options.at(-1)!.click();
    options[2]!.click();
    expect(chosen).toEqual(['u-ada']);
    expect(options.at(-1)?.getAttribute('aria-disabled')).toBe('true');
  });

  it('reports each change as aui-command-palette-query-changed, and narrows, ranks and highlights locally', async () => {
    const el = await mount();
    const queries: string[] = [];
    el.addEventListener('aui-command-palette-query-changed', (event) => queries.push((event as CustomEvent<{ query: string }>).detail.query));
    await type(el, 'ada');
    expect(queries).toEqual(['ada']);
    expect($$(el, '[role="group"]').map((group) => group.getAttribute('aria-labelledby'))).toHaveLength(1);
    expect($$(el, '[role="option"]').map((option) => option.textContent?.trim())).toEqual(['Ada Lovelace']);
    expect($$(el, 'mark').map((mark) => mark.textContent)).toEqual(['Ada']);
    expect($(el, '.count')?.textContent).toBe('1 result');
  });

  it('finds an item by a keyword without highlighting the label', async () => {
    const el = await mount({ query: 'finance' });
    expect($$(el, '[role="option"]').map((option) => option.querySelector('.label')?.textContent)).toEqual(['Quarterly audit']);
    expect($(el, 'mark')).toBeNull();
  });

  it('shows recent items first only while the box is empty', async () => {
    const el = await mount({ recent: [{ id: 'u-ada', label: 'Ada Lovelace' }] });
    expect($(el, '#group-0')?.textContent).toBe('Recent');
    const chosen: unknown[] = [];
    el.addEventListener('aui-command-palette-command-selected', (event) => chosen.push((event as CustomEvent).detail));
    $$(el, '[role="option"]')[0]!.click();
    expect(chosen).toEqual([{ id: 'u-ada', group: 'recent', query: '' }]);
    await type(el, 'launch');
    expect($$(el, '.group-label').map((label) => label.textContent)).toEqual(['Projects']);
  });

  it('shows host-filtered groups as supplied while still highlighting', async () => {
    const el = await mount({ filtering: 'host', query: 'zzz' });
    expect($$(el, '[role="option"]')).toHaveLength(5);
    await type(el, 'task');
    expect($$(el, 'mark').map((mark) => mark.textContent)).toEqual(['task']);
  });

  it('clears the words on the first Escape and asks to close on the second', async () => {
    const el = await mount({ query: 'ada' });
    const dismissed: unknown[] = [];
    const queries: string[] = [];
    el.addEventListener('aui-command-palette-dismissed', (event) => dismissed.push((event as CustomEvent).detail));
    el.addEventListener('aui-command-palette-query-changed', (event) => queries.push((event as CustomEvent<{ query: string }>).detail.query));
    await key(el, 'Escape');
    expect(queries).toEqual(['']);
    expect(dismissed).toHaveLength(0);
    await key(el, 'Escape');
    expect(dismissed).toEqual([{ reason: 'escape' }]);
    expect(el.open).toBe(true);
  });

  it('reports a backdrop press without closing itself', async () => {
    const el = await mount();
    const dismissed: unknown[] = [];
    el.addEventListener('aui-command-palette-dismissed', (event) => dismissed.push((event as CustomEvent).detail));
    $(el, '.backdrop')!.click();
    expect(dismissed).toEqual([{ reason: 'backdrop' }]);
    expect($(el, 'dialog')?.hasAttribute('open')).toBe(true);
  });

  it('shows and hides with the host-owned open property', async () => {
    const el = await mount({ open: false });
    expect($(el, 'dialog')?.hasAttribute('open')).toBe(false);
    el.open = true;
    await el.updateComplete;
    expect($(el, 'dialog')?.hasAttribute('open')).toBe(true);
    el.open = false;
    await el.updateComplete;
    expect($(el, 'dialog')?.hasAttribute('open')).toBe(false);
  });

  it('renders labels and descriptions as inert text', async () => {
    const el = await mount({ groups: [{ id: 'g', label: '<b>G</b>', items: [{ id: 'x', label: '<img src=x>', description: '**d**' }] }] });
    expect($(el, '.label')?.textContent).toBe('<img src=x>');
    expect($(el, '.label img, .description strong, .group-label b')).toBeNull();
  });
});

describe('CommandPalette states', () => {
  beforeEach(() => {
    clearLocaleContext(document);
    document.body.innerHTML = '';
  });

  it('says nothing is on offer, with no clear action, when the box is blank and the host gave nothing', async () => {
    const el = await mount({ groups: [], recent: [] });
    const block = $(el, '[part~="state"][data-kind="empty"]')!;
    expect(block.textContent).toContain('Nothing to show');
    expect(block.querySelector('button')).toBeNull();
    await type(el, 'zzz');
    const searched = $(el, '[part~="state"][data-kind="empty"]')!;
    expect(searched.textContent).toContain('Nothing matches that search');
    expect(searched.querySelector('button')?.textContent).toContain('Clear the search');
  });

  it('keeps the active option on the same item when the host replaces the results', async () => {
    const el = await mount();
    await key(el, 'ArrowDown');
    await key(el, 'ArrowDown');
    const activeId = $(el, 'input')!.getAttribute('aria-activedescendant')!;
    const activeItem = $(el, `#${activeId}`)!.textContent!.trim();
    const first = el.groups[0]!;
    el.groups = [{ ...first, items: [{ id: 'new-first', label: 'Zed' }, ...first.items] }, ...el.groups.slice(1)];
    await el.updateComplete;
    const nextId = $(el, 'input')!.getAttribute('aria-activedescendant')!;
    expect($(el, `#${nextId}`)!.textContent!.trim()).toBe(activeItem);
  });

  it('keeps the search box live and draws result silhouettes while loading', async () => {
    const el = await mount({ state: 'loading', query: 'lau' });
    expect($<HTMLInputElement>(el, 'input')?.disabled).toBe(false);
    expect($(el, '[part~="state"][data-kind="loading"] .state-skeleton')).not.toBeNull();
    expect($(el, '#results')?.hasAttribute('hidden')).toBe(true);
    expect($(el, 'input')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps arrived results choosable while streaming and offline', async () => {
    for (const state of ['streaming', 'offline'] as const) {
      const el = await mount({ state });
      expect($$(el, '[role="option"]')).toHaveLength(5);
      expect($(el, `[part~="state"][data-kind="${state}"]`)).not.toBeNull();
      el.remove();
    }
  });

  it('turns a search with no matches into the empty state, whose action clears the words', async () => {
    const el = await mount({ query: 'zzzz' });
    expect($(el, '[part~="state"]')?.getAttribute('data-kind')).toBe('empty');
    const queries: string[] = [];
    el.addEventListener('aui-command-palette-query-changed', (event) => queries.push((event as CustomEvent<{ query: string }>).detail.query));
    $<HTMLButtonElement>(el, '[part~="state-action"]')!.click();
    await el.updateComplete;
    expect(queries).toEqual(['']);
    expect($$(el, '[role="option"]').length).toBeGreaterThan(0);
  });

  it('refuses malformed groups and an unnamed palette honestly', async () => {
    expect($(await mount({ groups: [{ id: '', label: 'x', items: [] }] }), '[part~="state"]')?.getAttribute('data-kind')).toBe('error');
    expect($(await mount({ label: '' }), '[part~="state"]')?.getAttribute('data-kind')).toBe('error');
  });

  it('does not report a choice from the error state', async () => {
    const el = await mount({ state: 'error' });
    const chosen: unknown[] = [];
    el.addEventListener('aui-command-palette-command-selected', (event) => chosen.push(event));
    await key(el, 'Enter');
    expect(chosen).toHaveLength(0);
  });
});

describe('CommandPalette catalog entry', () => {
  it('declares states, described props, events and parts', () => {
    for (const state of REQUIRED_STATES) expect(CommandPaletteEntry.states[state]).toBeDefined();
    expect(() => assertStateCopy(CommandPaletteEntry.states)).not.toThrow();
    for (const [name, schema] of Object.entries(CommandPaletteEntry.props.shape)) {
      expect(schema.description, name).toBeTruthy();
    }
    expect(CommandPaletteEntry.events.Query.browserName).toBe('aui-command-palette-query-changed');
    expect(CommandPaletteEntry.events.Select.browserName).toBe('aui-command-palette-command-selected');
    expect(CommandPaletteEntry.parts).toEqual(expect.arrayContaining(['input', 'option', 'match', 'group-label']));
  });
});
