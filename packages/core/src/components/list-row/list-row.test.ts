import { describe, it, expect, beforeEach } from 'vitest';
import './list-row.js';
import { ListRowEntry, type ListRow, type ListRowAction } from './list-row.js';
import styles from './list-row.css?inline';

const ACTIONS: ListRowAction[] = [
  { id: 'pin', label: 'Pin', icon: '★' },
  { id: 'rename', label: 'Rename' },
];

const MENU_ITEMS = [
  { id: 'pin', label: 'Pin' },
  { id: 'remove', label: 'Remove' },
];

async function mount(props: Partial<ListRow> = {}): Promise<ListRow> {
  const el = document.createElement('aui-list-row') as ListRow;
  Object.assign(el, { title: 'Northwind service agreement', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function part(el: ListRow, name: string): Element | null {
  return el.shadowRoot?.querySelector(`[part~='${name}']`) ?? null;
}

function text(el: ListRow, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}

/** Every event of one name this row emitted, in order. */
function record(el: ListRow, name: string): CustomEvent[] {
  const seen: CustomEvent[] = [];
  el.addEventListener(name, (event) => seen.push(event as CustomEvent));
  return seen;
}

describe('ListRow element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('draws the title and opens on it', async () => {
    const el = await mount();
    const activated = record(el, 'aui-list-row-activated');
    expect(text(el, '.title')).toBe('Northwind service agreement');

    part(el, 'select')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(activated).toHaveLength(1);
    expect(activated[0]?.detail).toEqual({ title: 'Northwind service agreement' });
  });

  // RULE 3. The one every installer row had to find for itself.
  it('puts the time INSIDE the activating control, where it joins the accessible name', async () => {
    const el = await mount({ time: '7:41 AM', datetime: '2026-08-18T07:41:00Z' });
    const time = part(el, 'time');
    expect(time?.tagName.toLowerCase()).toBe('time');
    expect(time?.getAttribute('datetime')).toBe('2026-08-18T07:41:00Z');
    // Not merely present in the shadow root -- inside the button, which is what
    // makes it part of what a screen reader announces for the row.
    expect(part(el, 'select')?.contains(time!)).toBe(true);
    expect(part(el, 'select')?.textContent).toContain('7:41 AM');
  });

  it('carries the words in a span when there is no machine-readable instant to hold', async () => {
    // <time> with no datetime is valid only when its own text is a datetime
    // string, which "7:41 AM" is not. The words stay inside the control either
    // way -- that is the half that matters.
    const el = await mount({ time: '7:41 AM' });
    const time = part(el, 'time');
    expect(time?.tagName.toLowerCase()).toBe('span');
    expect(part(el, 'select')?.contains(time!)).toBe(true);
  });

  it('omits the timestamp entirely rather than drawing an empty slot', async () => {
    expect(part(await mount(), 'time')).toBeNull();
  });

  // RULE 2. The compliance rule from the visual-polish handoff.
  it('says the state in words as well as in colour, and hides only the dot', async () => {
    const el = await mount({ rowState: 'Ready to file', tone: 'warning' });
    expect(text(el, '.status-word')).toBe('Ready to file');
    expect(el.shadowRoot?.querySelector('.dot')?.getAttribute('aria-hidden')).toBe('true');
    // The dot repeats the word; it never replaces it. A status that is only a
    // coloured dot is a status a screen reader never receives.
    expect(part(el, 'status')?.textContent?.trim()).toBe('Ready to file');
  });

  it('puts the state inside the activating control too, so the row announces where it has got to', async () => {
    const el = await mount({ rowState: 'Ready to file' });
    expect(part(el, 'select')?.contains(part(el, 'status')!)).toBe(true);
  });

  it('shows no state block when nothing named one', async () => {
    expect(part(await mount(), 'status')).toBeNull();
  });

  // RULE 1. Revealed on hover AND on focus-within.
  it('reveals its quick actions on focus as well as on hover', () => {
    // Asserted against the source stylesheet: whether a :hover or
    // :focus-within rule can be read back out of a shadow root depends on the
    // environment's adoptedStyleSheets support, and this claim is about the
    // design. A reveal that named only :hover would be a set of controls the
    // keyboard cannot see it has.
    expect(styles).toMatch(/\.root:hover \.actions,\s*\.root:focus-within \.actions\s*\{\s*opacity: 1;/);
  });

  it('keeps the hidden actions focusable rather than removing them from the tree', async () => {
    // opacity, not display:none and not visibility:hidden. Only a technique
    // that leaves them focusable lets tabbing into one BE the thing that
    // reveals the set; anything else needs a second keyboard path, which is
    // how a hover-only row happens.
    const el = await mount({ actions: ACTIONS });
    const buttons = [...(el.shadowRoot?.querySelectorAll('.action') ?? [])];
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button.hasAttribute('hidden')).toBe(false);
      expect(button.hasAttribute('tabindex')).toBe(false);
      expect(button.hasAttribute('disabled')).toBe(false);
    }
    expect(styles).toContain('opacity: 0;');
    expect(styles).not.toMatch(/\.actions\s*\{[^}]*display:\s*none/);
    expect(styles).not.toMatch(/\.actions\s*\{[^}]*visibility:\s*hidden/);
  });

  it('shows the actions unconditionally under forced colors, which honours opacity', () => {
    expect(styles).toMatch(
      /@media \(forced-colors: active\)\s*\{[\s\S]*?\.actions\s*\{\s*opacity: 1;/,
    );
  });

  it('reports which action was pressed, by id', async () => {
    const el = await mount({ actions: ACTIONS });
    const pressed = record(el, 'aui-list-row-action');
    el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.action')[1]?.click();
    expect(pressed.map((event) => event.detail)).toEqual([{ id: 'rename' }]);
  });

  it('keeps the action icon out of the accessible name, so the label is the name', async () => {
    const el = await mount({ actions: ACTIONS });
    const icon = el.shadowRoot?.querySelector('.action-icon');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(text(el, '.action-label')).toBe('Pin');
  });

  // RULE 4. The one affordance a resting row has.
  it('draws the menu trigger outside the hover-revealed set, so a resting row says it has actions', async () => {
    const el = await mount({ menuItems: MENU_ITEMS });
    const menu = part(el, 'menu');
    expect(menu).not.toBeNull();
    expect(part(el, 'actions')?.contains(menu!) ?? false).toBe(false);
    // Nothing in the stylesheet fades it: a hover-only affordance does not
    // exist at all on a touch screen.
    expect(styles).not.toMatch(/\.menu\s*\{[^}]*opacity:\s*0/);
  });

  it('draws no menu trigger when the host wired no menu — an empty menu is worse than no button', async () => {
    expect(part(await mount(), 'menu')).toBeNull();
  });

  it('names the trigger for the row it acts on', async () => {
    const el = await mount({ menuItems: MENU_ITEMS });
    expect(part(el, 'menu')?.getAttribute('aria-label')).toBe(
      'More actions for Northwind service agreement',
    );
    expect(part(el, 'menu')?.getAttribute('aria-haspopup')).toBe('menu');
  });

  it('announces the menu as open only while the host says it is', async () => {
    const el = await mount({ menuItems: MENU_ITEMS });
    expect(part(el, 'menu')?.getAttribute('aria-expanded')).toBe('false');
    el.menuOpen = true;
    await el.updateComplete;
    expect(part(el, 'menu')?.getAttribute('aria-expanded')).toBe('true');
  });

  // RULE 5. Four menu/direct-action routes, one backwards-compatible request.
  it.each([
    [
      'the menu button',
      'menu',
      'action-affordance',
      (el: ListRow) => (part(el, 'menu') as HTMLButtonElement).click(),
    ],
    [
      'right-click anywhere on the row',
      'menu',
      'pointer-context-menu',
      (el: ListRow) =>
        part(el, 'root')?.dispatchEvent(
          new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 12, clientY: 34 }),
        ),
    ],
    [
      'Shift+F10',
      'menu',
      'keyboard-context-menu',
      (el: ListRow) =>
        part(el, 'root')?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }),
        ),
    ],
    [
      'the ContextMenu key',
      'menu',
      'keyboard-context-menu',
      (el: ListRow) =>
        part(el, 'root')?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true }),
        ),
    ],
    [
      'F2',
      'rename',
      'f2',
      (el: ListRow) =>
        part(el, 'root')?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }),
        ),
    ],
  ])('reports the safe intent and reason from %s', async (_gesture, intent, reason, gesture) => {
    const el = await mount({ menuItems: MENU_ITEMS });
    const requested = record(el, 'aui-list-row-menu');
    gesture(el as ListRow);
    expect(requested).toHaveLength(1);
    expect(typeof (requested[0]?.detail as { x: number }).x).toBe('number');
    expect(typeof (requested[0]?.detail as { y: number }).y).toBe('number');
    expect(requested[0]?.detail).toMatchObject({ intent, reason });
  });

  it('anchors a right-click where the pointer actually was', async () => {
    const el = await mount({ menuItems: MENU_ITEMS });
    const requested = record(el, 'aui-list-row-menu');
    part(el, 'root')?.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 12, clientY: 34 }),
    );
    expect(requested[0]?.detail).toEqual({
      x: 12,
      y: 34,
      pointerX: 12,
      pointerY: 34,
      intent: 'menu',
      reason: 'pointer-context-menu',
    });
  });

  it('keeps legacy x/y anchors on every request while pointer coordinates stay optional', async () => {
    const el = await mount({ menuItems: MENU_ITEMS });
    const requested = record(el, 'aui-list-row-menu');
    (part(el, 'menu') as HTMLButtonElement).click();
    part(el, 'root')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }),
    );
    for (const event of requested) {
      expect(typeof event.detail.x).toBe('number');
      expect(typeof event.detail.y).toBe('number');
      expect(event.detail).not.toHaveProperty('pointerX');
      expect(event.detail).not.toHaveProperty('pointerY');
    }
  });

  it('composes richer action names, descriptions, and toggle state from plain data', async () => {
    const el = await mount({
      actions: [
        {
          id: 'pin',
          label: 'Pin',
          icon: '★',
          ariaLabel: 'Pin Northwind service agreement',
          description: 'Keeps this trail at the top of the list.',
          pressed: true,
        },
      ],
    });
    const action = part(el, 'action');
    const description = el.shadowRoot?.querySelector('.action-description');
    expect(action?.getAttribute('aria-label')).toBe('Pin Northwind service agreement');
    expect(action?.getAttribute('aria-pressed')).toBe('true');
    expect(action?.getAttribute('aria-describedby')).toBe(description?.id);
    expect(description?.textContent?.trim()).toBe('Keeps this trail at the top of the list.');
    expect(action?.querySelector('script,iframe,object')).toBeNull();
  });

  it('leaves the platform menu alone when there is no row menu to put in its place', async () => {
    // All five installer rows suppress the browser's own menu unconditionally.
    // With no items wired that trades Copy and Inspect for nothing at all.
    const el = await mount();
    const requested = record(el, 'aui-list-row-menu');
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    part(el, 'root')?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(requested).toHaveLength(0);
  });

  it('does not swallow a key it has no menu for', async () => {
    const el = await mount();
    const event = new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true });
    part(el, 'root')?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('leaves ordinary typing and arrow keys to the surface around it', async () => {
    const el = await mount({ menuItems: MENU_ITEMS });
    const requested = record(el, 'aui-list-row-menu');
    for (const key of ['ArrowDown', 'Enter', 'F10', 'a']) {
      part(el, 'root')?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    }
    // Bare F10 is the menu bar, not the context menu -- only Shift+F10 is.
    expect(requested).toHaveLength(0);
  });

  it('marks the open row with aria-current, and says nothing about the others', async () => {
    expect(part(await mount({ selected: true }), 'select')?.getAttribute('aria-current')).toBe('true');
    expect(part(await mount(), 'select')?.hasAttribute('aria-current')).toBe(false);
  });

  it('expands the leading mark for a reader instead of dropping the fact', async () => {
    const el = await mount({ leading: 'DOC', leadingLabel: 'Document' });
    expect(text(el, '.leading-mark')).toBe('DOC');
    expect(el.shadowRoot?.querySelector('.leading-mark')?.getAttribute('aria-hidden')).toBe('true');
    expect(text(el, '.leading-full')).toBe('Document');
  });

  it('leaves the mark readable when there is no full name to say instead', async () => {
    // A code read aloud is worse than a word and far better than silence.
    const el = await mount({ leading: 'DOC' });
    expect(el.shadowRoot?.querySelector('.leading-mark')?.hasAttribute('aria-hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.leading-full')).toBeNull();
  });

  it('draws no leading tile when there is no mark for it', async () => {
    expect(part(await mount({ leadingLabel: 'Document' }), 'leading')).toBeNull();
  });

  it('draws the second line only when it has something to carry', async () => {
    const bare = await mount();
    expect(bare.shadowRoot?.querySelector('.line-secondary')).toBeNull();

    const withSnippet = await mount({ snippet: 'Renewal terms attached.' });
    expect(text(withSnippet, '.snippet')).toBe('Renewal terms attached.');
    expect(part(withSnippet, 'meta')).toBeNull();

    const withMeta = await mount({ meta: 'From Priya Raman' });
    expect(text(withMeta, '.meta')).toBe('From Priya Raman');
    expect(part(withMeta, 'snippet')).toBeNull();
  });

  it('repoints the palette from the tone, on the host where the token blocks can see it', async () => {
    const el = await mount({ tone: 'danger' });
    expect(el.getAttribute('data-palette')).toBe('danger');
  });

  it('removes the attribute for neutral rather than naming a palette that does not exist', async () => {
    const el = await mount({ tone: 'danger' });
    el.tone = 'neutral';
    await el.updateComplete;
    expect(el.hasAttribute('data-palette')).toBe(false);
  });

  it('falls back to neutral when handed a tone it does not know', async () => {
    const el = await mount({ tone: 'urgent' as ListRow['tone'] });
    expect(el.hasAttribute('data-palette')).toBe(false);
  });

  it('shows the error state rather than a pressable blank strip when the title is missing', async () => {
    const el = await mount({ title: '   ' });
    expect(part(el, 'root')).toBeNull();
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('error');
  });

  it('announces the designed state instead of the row when there is no row to show', async () => {
    // `empty` and `error` replace the row; `streaming` and `offline` keep it,
    // which the three tests below hold.
    const el = await mount({ state: 'empty' });
    expect(part(el, 'root')).toBeNull();
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('empty');
  });

  it('draws the leading mark beside the title while loading, not three generic lines', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelector('.sk-row > .sk-circle')).not.toBeNull();
    expect(skeleton?.querySelector('.sk-row > .sk-line')).not.toBeNull();
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the row on screen while streaming, under the live indicator', async () => {
    const el = await mount({ state: 'streaming', snippet: 'Signed by both parties' });
    expect(text(el, '.title')).toBe('Northwind service agreement');
    const block = part(el, 'state');
    expect(block?.getAttribute('data-kind')).toBe('streaming');
    expect(block?.querySelector('.state-dots')).not.toBeNull();
  });

  it('keeps the row when offline and marks it stale rather than blanking it', async () => {
    const el = await mount({ state: 'offline' });
    expect(part(el, 'root')).not.toBeNull();
    expect(text(el, '.title')).toBe('Northwind service agreement');
    const block = part(el, 'state');
    expect(block?.getAttribute('data-kind')).toBe('offline');
    expect(block?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'busy' as ListRow['state'] });
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('error');
  });

  it('rings focus on :focus-visible only', () => {
    expect(styles).toContain(':focus-visible');
    expect(styles.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/(^|[^-\w:]):focus(?![-\w(])/);
  });
});

describe('ListRow navigation boundary', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it.each(['/items/42', './review?queue=mine#current', 'https://example.com/items/42'])(
    'renders a safe target as a privacy-bounded anchor: %s',
    async (href) => {
      const el = await mount({ href });
      const select = part(el, 'select');
      expect(select?.tagName).toBe('A');
      expect(select?.getAttribute('href')).toBe(href);
      expect(select?.hasAttribute('target')).toBe(false);
      expect(select?.getAttribute('rel')).toBe('noopener noreferrer');
      expect(select?.getAttribute('referrerpolicy')).toBe('no-referrer');
    },
  );

  it.each([
    'javascript:alert(1)',
    'data:text/html,unsafe',
    '//evil.example/path',
    'https://user:secret@example.com/',
    ' /space',
    '/back\\slash',
    '/bad%zz',
    'http://[bad',
  ])('falls back to a button instead of exposing an unsafe target: %s', async (href) => {
    const el = await mount({ href });
    const select = part(el, 'select');
    expect(select?.tagName).toBe('BUTTON');
    expect(select?.hasAttribute('href')).toBe(false);
  });

  it.each([
    ['plain', {}],
    ['control-modified', { ctrlKey: true }],
    ['shift-modified', { shiftKey: true }],
  ])('keeps a %s activation host-controlled and reports it once', async (_label, init) => {
    const el = await mount({ href: '/items/42' });
    const activated = record(el, 'aui-list-row-activated');
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
    part(el, 'select')?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(activated.map(({ detail }) => detail)).toEqual([
      { title: 'Northwind service agreement' },
    ]);
  });

  it('keeps a middle-click host-controlled and reports it once', async () => {
    const el = await mount({ href: '/items/42' });
    const activated = record(el, 'aui-list-row-activated');
    const event = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    part(el, 'select')?.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(activated).toHaveLength(1);
  });

  it('keeps focus and the anchor identity when a safe target changes', async () => {
    const el = await mount({ href: '/items/42' });
    const select = part(el, 'select') as HTMLAnchorElement;
    select.focus();
    el.href = '/items/43';
    await el.updateComplete;
    expect(part(el, 'select')).toBe(select);
    expect(el.shadowRoot?.activeElement).toBe(select);
    expect(select.getAttribute('href')).toBe('/items/43');
  });

  it.each(['/items/42', 'https://example.com/items/42'])('accepts a safe catalog target: %s', (href) => {
    expect(
      ListRowEntry.props.safeParse({ title: 'Northwind service agreement', href, state: 'ready' })
        .success,
    ).toBe(true);
  });

  it.each(['javascript:alert(1)', '//evil.example/path', 'https://user:secret@example.com/'])(
    'rejects an unsafe catalog target: %s',
    (href) => {
      expect(
        ListRowEntry.props.safeParse({ title: 'Northwind service agreement', href, state: 'ready' })
          .success,
      ).toBe(false);
    },
  );
});

describe('ListRow entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(ListRowEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(ListRowEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits', () => {
    expect([...ListRowEntry.parts].sort()).toEqual([
      'action',
      'actions',
      'leading',
      'menu',
      'meta',
      'root',
      'select',
      'snippet',
      'state',
      'state-action',
      'state-glyph',
      'status',
      'time',
      'title',
    ]);
  });

  it('emits every declared part from the preview payload', async () => {
    // The catalog-wide parts guard asserts this too; keeping it here means a
    // part that stops being emitted fails in the component's own suite rather
    // than only in a sweep that names twelve other components.
    const el = await mount(ListRowEntry.preview!.props as Partial<ListRow>);
    const emitted = new Set<string>();
    for (const node of el.shadowRoot?.querySelectorAll('[part]') ?? []) {
      for (const token of (node.getAttribute('part') ?? '').split(/\s+/)) emitted.add(token);
    }
    // Every `state*` part belongs to the state block, which a ready row does
    // not render.
    const inReady = ListRowEntry.parts.filter((name) => !name.startsWith('state'));
    expect([...emitted].sort()).toEqual([...inReady].sort());
  });

  it('offers no consent vocabulary of its own', () => {
    // A row action reading "Approve" would make a row a consent gate, and a
    // consent control inside a shadow root disappears with the element that
    // fails to upgrade. Approval belongs to ActionCard, in the host's light
    // DOM (this repo's issue #18).
    const preview = ListRowEntry.preview!.props as { actions: ListRowAction[] };
    const labels = preview.actions.map((action) => action.label.toLowerCase()).join(' ');
    for (const phrase of ['approve', 'decline', 'confirm', 'allow', 'deny', 'authorize']) {
      expect(labels).not.toContain(phrase);
    }
  });

  it('does not draw the menu it asks for', () => {
    // The row reports WHERE; the host opens its own menu there. A row menu is
    // where a destructive action lives, and one drawn in a shadow root goes
    // away with the element rather than merely losing its styling.
    expect(ListRowEntry.acceptsChildren).toBe(false);
    expect(Object.keys(ListRowEntry.events).sort()).toEqual([
      'ActionActivated',
      'Activated',
      'MenuRequested',
    ]);
  });

  it('gives the title a width floor, so it cannot be squeezed to nothing', () => {
    // REGRESSION, 2026-08-19. `.title` was `min-inline-size: 0` beside a time
    // and a state word that never yield, so in a 340px row it rendered as
    // "N.." -- two characters and an ellipsis. A title truncated to its first
    // word still identifies the row; two characters identify nothing, which is
    // the single job this component has.
    //
    // Asserted against the source stylesheet for the reason the actions-reveal
    // test above gives: whether a rule reads back out of a shadow root depends
    // on the environment's adoptedStyleSheets support, and this claim is about
    // the design. jsdom performs no layout either, so there is no measured
    // width to check instead.
    const rules = styles.replace(/\/\*[\s\S]*?\*\//g, '');
    const title = /\.title\s*\{([^}]*)\}/.exec(rules)?.[1] ?? '';
    expect(title, '.title rule not found').not.toBe('');
    expect(title, '.title must not be allowed to shrink to zero').not.toMatch(
      /min-inline-size:\s*0\s*;/,
    );
    // `min()` and not a bare floor: a hard minimum inside a container narrower
    // than it overflows the parent instead of yielding, which pushes the page
    // sideways on a phone. Same reasoning as grid.css's track expression.
    expect(title).toMatch(/min-inline-size:\s*min\(/);
  });

  it('lets the state word yield before the title does, and never the time', () => {
    // The order of sacrifice IS the design: a state word losing its tail still
    // reads from the coloured dot beside it, a time losing its tail is a
    // DIFFERENT time, and the title is what the row exists to identify.
    const rules = styles.replace(/\/\*[\s\S]*?\*\//g, '');
    const status = /\.status\s*\{([^}]*)\}/.exec(rules)?.[1] ?? '';
    const time = /\.time\s*\{([^}]*)\}/.exec(rules)?.[1] ?? '';
    expect(status, '.status rule not found').not.toBe('');
    expect(status, '.status must be shrinkable').toMatch(/flex:\s*0\s+1\s+auto/);
    expect(time, '.time must never shrink').toMatch(/flex:\s*none/);
  });
});
