import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import './menu.js';
import { MenuEntry, type Menu, type MenuItem } from './menu.js';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';

const ITEMS: MenuItem[] = [
  { id: 'rename', label: 'Rename' },
  { id: 'export', label: 'Export as CSV', icon: '↓' },
  { id: 'archive', label: 'Archive', disabled: true },
  { id: 'delete', label: 'Delete workspace', destructive: true },
];

async function mount(props: Partial<Menu> = {}): Promise<Menu> {
  const el = document.createElement('aui-menu') as Menu;
  Object.assign(el, { items: ITEMS, open: true, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function items(el: Menu): HTMLButtonElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.item') ?? [])];
}

function query(el: Menu, selector: string): HTMLElement | null {
  return el.shadowRoot?.querySelector<HTMLElement>(selector) ?? null;
}

function events(el: Menu, name: string): unknown[] {
  const seen: unknown[] = [];
  el.addEventListener(name, (event) => seen.push((event as CustomEvent).detail));
  return seen;
}

/** Every `part` token emitted anywhere in the shadow root, as the guard reads it. */
function emittedParts(el: Menu): Set<string> {
  const found = new Set<string>();
  for (const node of el.shadowRoot?.querySelectorAll('[part]') ?? []) {
    for (const token of (node.getAttribute('part') ?? '').split(/\s+/)) if (token) found.add(token);
  }
  return found;
}

/**
 * A real key press: `composed` is what lets it cross the shadow boundary at
 * all, so a test asserting that stopPropagation kept it from the host would
 * otherwise pass while proving nothing.
 */
async function press(el: Menu, key: string, shiftKey = false): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', {
    key,
    shiftKey,
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  (items(el).find((item) => item.tabIndex === 0) ?? query(el, '.root'))?.dispatchEvent(event);
  await el.updateComplete;
  return event;
}

function tabIndexes(el: Menu): (string | null)[] {
  return items(el).map((item) => item.getAttribute('tabindex'));
}

describe('Menu element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    clearLocaleContext(document);
  });

  it('routes default accessible and state copy through the message provider', async () => {
    setLocaleContext(document, { messages: ({ id }) => `[${id}]` });
    const ready = await mount();
    expect(query(ready, '[role="menu"]')?.getAttribute('aria-label')).toBe('[menu.label]');

    const empty = await mount({ items: [] });
    expect(query(empty, '.state-title')?.textContent).toBe('[menu.state.empty.title]');
    expect(query(empty, '.state-detail')?.textContent).toBe('[menu.state.empty.detail]');
    expect(query(empty, '.state-action')?.textContent).toBe('[menu.state.empty.action]');
  });

  it('renders one action per item, in order, inside a role="menu"', async () => {
    const el = await mount();
    expect(query(el, '[role="menu"]')).not.toBeNull();
    expect(items(el)).toHaveLength(4);
    expect(items(el).map((item) => item.getAttribute('role'))).toEqual(
      ['menuitem', 'menuitem', 'menuitem', 'menuitem'],
    );
    expect(items(el)[0]?.textContent).toContain('Rename');
  });

  it('gives the menu an accessible name, with a safe default', async () => {
    expect(query(await mount(), '[role="menu"]')?.getAttribute('aria-label')).toBe('Actions');
    expect(
      query(await mount({ label: 'Workspace actions' }), '[role="menu"]')?.getAttribute(
        'aria-label',
      ),
    ).toBe('Workspace actions');
    expect(query(await mount({ label: '  ' }), '[role="menu"]')?.getAttribute('aria-label')).toBe(
      'Actions',
    );
  });

  it('applies public identity and external labelling to the actual menu panel', async () => {
    const el = await mount({ panelId: 'account-menu', labelledBy: 'account-trigger' });
    const panel = query(el, '[role="menu"]');
    expect(panel?.id).toBe('account-menu');
    expect(panel?.getAttribute('aria-labelledby')).toBe('account-trigger');
    expect(panel?.hasAttribute('aria-label')).toBe(false);
  });

  it('exposes every visible action label as a public styling part', async () => {
    const el = await mount();
    expect(items(el).map((item) => item.querySelector('.label')?.getAttribute('part'))).toEqual([
      'label',
      'label',
      'label',
      'label',
    ]);
  });

  it('draws the list only while it is open', async () => {
    const el = await mount({ open: false });
    expect(query(el, '[role="menu"]')).toBeNull();
    expect(query(el, '[part="root"]')).not.toBeNull();

    el.open = true;
    await el.updateComplete;
    expect(query(el, '[role="menu"]')).not.toBeNull();
  });

  it('keeps a SINGLE roving tab stop, which is what makes the list reachable at all', async () => {
    // The keyboard guard exempts tabindex="-1" only inside a composite that
    // keeps exactly one member at tabindex="0". Zero would make the whole list
    // unreachable by Tab -- the real defect a roving index introduces -- and
    // two would mean it is not roving at all.
    const el = await mount();
    expect(tabIndexes(el)).toEqual(['0', '-1', '-1', '-1']);
    expect(query(el, '[role="menu"]')?.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
  });

  it('moves the tab stop with Down and Up, wrapping at both ends', async () => {
    const el = await mount();
    await press(el, 'ArrowDown');
    expect(tabIndexes(el)).toEqual(['-1', '0', '-1', '-1']);

    await press(el, 'ArrowUp');
    expect(tabIndexes(el)).toEqual(['0', '-1', '-1', '-1']);

    // Wrapping backwards off the first item lands on the last, not nowhere.
    await press(el, 'ArrowUp');
    expect(tabIndexes(el)).toEqual(['-1', '-1', '-1', '0']);

    await press(el, 'ArrowDown');
    expect(tabIndexes(el)).toEqual(['0', '-1', '-1', '-1']);
  });

  it('jumps to the ends with Home and End', async () => {
    const el = await mount();
    await press(el, 'End');
    expect(tabIndexes(el)).toEqual(['-1', '-1', '-1', '0']);
    await press(el, 'Home');
    expect(tabIndexes(el)).toEqual(['0', '-1', '-1', '-1']);
  });

  it('stops Home, End and the arrows from scrolling the page out from under the list', async () => {
    const el = await mount();
    for (const key of ['ArrowDown', 'ArrowUp', 'Home', 'End']) {
      expect((await press(el, key)).defaultPrevented).toBe(true);
    }
  });

  it('leaves keys it does not handle alone', async () => {
    const el = await mount();
    const event = await press(el, 'ArrowRight');
    expect(event.defaultPrevented).toBe(false);
    expect(tabIndexes(el)).toEqual(['0', '-1', '-1', '-1']);
  });

  it('moving the tab stop never ACTIVATES — every item here starts something', async () => {
    // The opposite of aui-tabs, where a move only changes which view is on
    // screen. Arrowing past "Delete workspace" must never run it.
    const el = await mount();
    const picked = events(el, 'aui-menu-item-selected');
    await press(el, 'End');
    await press(el, 'Home');
    expect(picked).toEqual([]);
  });

  it('clamps a stale tab stop when the host swaps the list under an open menu', async () => {
    // Leaving the stale index would leave the composite with NO member at
    // tabindex="0", and a menu Tab cannot enter is a menu a keyboard has lost.
    const el = await mount();
    await press(el, 'End');
    expect(tabIndexes(el)).toEqual(['-1', '-1', '-1', '0']);

    el.items = [{ id: 'rename', label: 'Rename' }];
    await el.updateComplete;
    expect(tabIndexes(el)).toEqual(['0']);
    expect(query(el, '[role="menu"]')?.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
  });

  it('reports which action was picked, by id', async () => {
    const el = await mount();
    const picked = events(el, 'aui-menu-item-selected');
    items(el)[1]?.click();
    await el.updateComplete;
    expect(picked).toEqual([{ id: 'export' }]);
  });

  it('marks an unavailable action aria-disabled rather than disabled, and refuses to run it', async () => {
    // A natively disabled button leaves the accessibility tree entirely, so a
    // person walking the list would never learn the action exists. This keeps
    // it announced and in the traversal; activation is what refuses.
    const el = await mount();
    const picked = events(el, 'aui-menu-item-selected');
    const archive = items(el)[2]!;
    expect(archive.getAttribute('aria-disabled')).toBe('true');
    expect(archive.hasAttribute('disabled')).toBe(false);

    archive.click();
    await el.updateComplete;
    expect(picked).toEqual([]);
  });

  it('keeps an unavailable action in the arrow traversal', async () => {
    const el = await mount();
    await press(el, 'ArrowDown');
    await press(el, 'ArrowDown');
    expect(tabIndexes(el)).toEqual(['-1', '-1', '0', '-1']);
  });

  it('marks a destructive action so the danger palette can find it', async () => {
    // Styled by re-pointing the palette roles at the ITEM: root.css's
    // [data-palette] rules live in the light DOM and never apply inside a
    // shadow root, and only one item in the list is destructive, so the
    // host-level attribute every other component sets cannot express it.
    const el = await mount();
    expect(items(el).map((item) => item.hasAttribute('data-destructive'))).toEqual([
      false,
      false,
      false,
      true,
    ]);
  });

  it('draws a decorative icon that is never read aloud', async () => {
    const el = await mount();
    const icon = items(el)[1]?.querySelector('.icon');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    // The label still carries the whole meaning, so a missing or unsupported
    // glyph costs nothing.
    expect(items(el)[1]?.querySelector('.label')?.textContent?.trim()).toBe('Export as CSV');
  });

  it('catches an outside press on its OWN element rather than a document listener', async () => {
    // The whole reason this component exists. A document-level click listener
    // sees events retargeted at the shadow HOST, so a press on an item reads
    // as a press on the component and the menu closes under the person using
    // it — silently, with nothing thrown.
    const el = await mount();
    const dismissed = events(el, 'aui-menu-dismissed');
    expect(query(el, '.catcher')).not.toBeNull();
    query(el, '.catcher')?.click();
    await el.updateComplete;
    expect(dismissed).toEqual([{ reason: 'outside' }]);
  });

  it('renders no catcher when it is closed', async () => {
    // A full-viewport layer left behind by a closed menu swallows every press
    // on the page, and nothing about it is visible.
    expect(query(await mount({ open: false }), '.catcher')).toBeNull();
  });

  it('reports Escape, and keeps the key from reaching a dialog behind it', async () => {
    const el = await mount();
    const dismissed = events(el, 'aui-menu-dismissed');
    const outer: string[] = [];
    el.addEventListener('keydown', () => outer.push('reached the host'));

    await press(el, 'Escape');
    expect(dismissed).toEqual([{ reason: 'escape' }]);
    expect(outer).toEqual([]);
  });

  it('asks the host to close on Tab and Shift+Tab without blocking native focus movement', async () => {
    const el = await mount();
    const dismissed = events(el, 'aui-menu-dismissed');
    const outer: string[] = [];
    el.addEventListener('keydown', () => outer.push('reached the host'));

    const forward = await press(el, 'Tab');
    const backward = await press(el, 'Tab', true);

    expect(dismissed).toEqual([{ reason: 'tab' }, { reason: 'tab' }]);
    expect(forward.defaultPrevented).toBe(false);
    expect(backward.defaultPrevented).toBe(false);
    expect(backward.shiftKey).toBe(true);
    expect(outer).toEqual(['reached the host', 'reached the host']);
  });

  it('does not restore the opener over the focus target when the host closes for Tab', async () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const el = await mount({ open: false });
    el.open = true;
    await el.updateComplete;

    const next = document.createElement('button');
    document.body.append(next);
    el.addEventListener('aui-menu-dismissed', (event) => {
      if ((event as CustomEvent).detail.reason === 'tab') el.open = false;
    });

    const event = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    items(el)[0]?.dispatchEvent(event);
    next.focus();
    await el.updateComplete;

    expect(el.open).toBe(false);
    expect(document.activeElement).toBe(next);
  });

  it('lets every key through while it is closed', async () => {
    // A closed menu that still answered Escape would swallow the key from the
    // dialog around it.
    const el = await mount({ open: false });
    const dismissed = events(el, 'aui-menu-dismissed');
    const outer: string[] = [];
    el.addEventListener('keydown', () => outer.push('reached the host'));

    await press(el, 'Escape');
    expect(dismissed).toEqual([]);
    expect(outer).toEqual(['reached the host']);
  });

  it('is CONTROLLED: picking and dismissing both leave it open until the host says otherwise', async () => {
    const el = await mount();
    items(el)[0]?.click();
    await press(el, 'Escape');
    await press(el, 'Tab');
    query(el, '.catcher')?.click();
    await el.updateComplete;
    expect(el.open).toBe(true);
    expect(query(el, '[role="menu"]')).not.toBeNull();
  });

  it('moves focus onto the first action when it opens, and hands it back when it closes', async () => {
    // Read through getRootNode(), never document.activeElement — inside a
    // shadow root that resolves to the shadow HOST, so a restore built on it
    // hands focus to the wrong element and nothing throws.
    const opener = document.createElement('button');
    opener.textContent = 'Open the actions';
    document.body.append(opener);
    opener.focus();

    const el = await mount({ open: false });
    el.open = true;
    await el.updateComplete;
    expect(el.shadowRoot?.activeElement).toBe(items(el)[0]);

    el.open = false;
    await el.updateComplete;
    expect(document.activeElement).toBe(opener);
  });

  it('puts the tab stop back on the first action each time it re-opens', async () => {
    const el = await mount();
    await press(el, 'End');
    expect(tabIndexes(el)).toEqual(['-1', '-1', '-1', '0']);

    el.open = false;
    await el.updateComplete;
    el.open = true;
    await el.updateComplete;
    expect(tabIndexes(el)).toEqual(['0', '-1', '-1', '-1']);
  });

  it('does NOT take focus from a list that was already open when it mounted', async () => {
    // A menu open at first render did not just open — nothing a person did put
    // it there — and stealing focus at page load is the one thing an overlay
    // must never do.
    const elsewhere = document.createElement('button');
    elsewhere.textContent = 'Somewhere else';
    document.body.append(elsewhere);
    elsewhere.focus();

    const el = await mount({ open: true });
    expect(document.activeElement).toBe(elsewhere);
    expect(el.shadowRoot?.activeElement).toBeNull();
  });

  it('resolves an empty list to the empty state rather than an empty role="menu"', async () => {
    // An empty composite promises a widget to a screen reader and then holds
    // no members of it — and, having nothing at tabindex="0", Tab cannot enter
    // it either.
    const el = await mount({ items: [] });
    expect(query(el, '[role="menu"]')).toBeNull();
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('empty');
    expect(query(el, '.state-action')?.textContent?.trim()).not.toBe('');
  });

  it('reflects placement, coercing an unrecognised one rather than leaving the list unplaced', async () => {
    expect((await mount({ placement: 'start' })).getAttribute('placement')).toBe('start');
    expect((await mount()).getAttribute('placement')).toBe('bottom');

    const el = await mount({ placement: 'sideways' as Menu['placement'] });
    expect(el.placement).toBe('bottom');
    expect(el.getAttribute('placement')).toBe('bottom');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'shown' as Menu['state'] });
    expect(query(el, '.state')?.getAttribute('data-kind')).toBe('error');
    // U-018 (#96): the block is de-roled; the assertive channel announces an
    // error transition, and stays silent for initial content like this one.
    expect(query(el, '.state')?.hasAttribute('role')).toBe(false);
    expect(query(el, '.surface-live-region')?.textContent).toBe('');
  });

  it('never reads document — the whole reason the three installer versions diverged', () => {
    const source = readFileSync(join(import.meta.dirname, 'menu.ts'), 'utf8');
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/\bdocument\s*\./);
  });
});

describe('Menu entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(MenuEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop, including every field of an item', () => {
    for (const [, schema] of Object.entries(MenuEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
    // Zod's array `element` is not on the ZodTypeAny union the shape index
    // returns, so it needs narrowing rather than a bare property access.
    const items = MenuEntry.props.shape.items as unknown as { element: { shape: Record<string, { description?: string }> } };
    const item = items.element.shape;
    for (const [, schema] of Object.entries(item)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', async () => {
    // Both directions, swept across the configurations that gate a part:
    // `root` and `state` never coexist, and `panel`/`item` need an open menu
    // with something in it. A declared part that is never emitted is a
    // consumer's selector silently matching nothing.
    const emitted = new Set<string>();
    for (const props of [
      { open: true, items: ITEMS },
      { open: false, items: ITEMS },
      { open: true, items: [] },
    ]) {
      for (const part of emittedParts(await mount(props))) emitted.add(part);
    }
    expect([...emitted].sort()).toEqual([...MenuEntry.parts].sort());
  });

  it('projects no children — the actions are data, not markup', () => {
    expect(MenuEntry.acceptsChildren).toBe(false);
  });

  it('ships no approval vocabulary, in its copy OR in any example action', async () => {
    // consent-boundary.test.ts pins the allowlist to ToolCallCard alone and
    // reads the LABEL of every focusable control in the shadow root — so a
    // preview action reading "Approve" would put this component on the wrong
    // side of that boundary in the guard's own sweep, not merely in prose.
    const words = [
      'approve',
      'decline',
      'deny',
      'reject',
      'confirm',
      'allow',
      'authorize',
      'authorise',
      'consent',
      'permit',
      'run it',
      "don't run",
      'do not run',
      'go ahead',
    ];
    const el = await mount({ items: MenuEntry.preview!.props.items as MenuItem[] });
    const shipped = [
      MenuEntry.description,
      ...items(el).map((item) => item.textContent ?? ''),
      ...Object.values(MenuEntry.states).map(
        (copy) => `${copy.title} ${copy.detail ?? ''} ${copy.action ?? ''}`,
      ),
    ]
      .join(' ')
      .toLowerCase()
      .replace(/\s+/g, ' ');
    expect(words.filter((word) => shipped.includes(word))).toEqual([]);
  });
});
