import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import './state-panel.js';
import {
  StatePanelEntry,
  type StateChange,
  type StateField,
  type StatePanel,
} from './state-panel.js';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext } from '../../localization.js';
import styles from './state-panel.css?inline';

afterEach(() => clearLocaleContext(document));

const FIELDS: StateField[] = [
  { id: '/revision', path: '/revision', value: '2', change: 'changed' },
  {
    id: '/approvals/call-1/status',
    path: '/approvals/call-1/status',
    value: 'pending',
    change: 'unchanged',
    conflict: true,
  },
  { id: '/draft/title', path: '/draft/title', value: 'Refund policy', change: 'added' },
  { id: '/draft/owner', path: '/draft/owner', value: '', change: 'removed' },
];

const CHANGES: StateChange[] = [
  { id: 'c3', path: '/draft/title', change: 'added', at: '14:02', summary: 'Set to "Refund policy"' },
  { id: 'c2', path: '/revision', change: 'changed', at: '14:01', summary: '1 to 2' },
];

async function mount(props: Partial<StatePanel> = {}): Promise<StatePanel> {
  const el = document.createElement('aui-state-panel') as StatePanel;
  Object.assign(el, { label: 'Shared state', fields: FIELDS, changes: CHANGES, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function rows(el: StatePanel): HTMLElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLElement>('tr.field') ?? [])];
}

function text(node: Element | null | undefined): string {
  return (node?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('StatePanel entry', () => {
  it('declares all five states', () => {
    for (const state of REQUIRED_STATES) {
      expect(StatePanelEntry.states[state]).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [name, schema] of Object.entries(StatePanelEntry.props.shape)) {
      expect(schema.description, name).toBeTruthy();
    }
  });

  it('names only entries that exist as alternatives', () => {
    expect(StatePanelEntry.alternatives).toEqual(['Timeline', 'TaskList', 'FactGrid']);
  });

  it('accepts its own preview payload', () => {
    expect(() => StatePanelEntry.props.parse(StatePanelEntry.preview?.props)).not.toThrow();
  });
});

describe('StatePanel element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders the shared state as a record of path, value and change', async () => {
    const el = await mount();
    expect(rows(el).map((row) => text(row.querySelector('.path')))).toEqual([
      '/revision',
      '/approvals/call-1/status',
      '/draft/title',
      '/draft/owner',
    ]);
    expect(text(rows(el)[0]?.querySelector('.value'))).toBe('2');
  });

  it('states each change in words, so the tint is never the only signal', async () => {
    const el = await mount();
    expect(text(rows(el)[0]?.querySelector('.change-word'))).toBe('Changed');
    expect(text(rows(el)[2]?.querySelector('.change-word'))).toBe('Added');
    expect(text(rows(el)[3]?.querySelector('.change-word'))).toBe('Removed');
    // The glyph is decoration and says so; the word is the reading.
    expect(rows(el)[2]?.querySelector('.mark')?.getAttribute('aria-hidden')).toBe('true');
    // An unchanged row says nothing at all rather than repeating "Unchanged"
    // on every quiet line of a two-hundred-row record.
    expect(rows(el)[1]?.querySelector('.change-word')).toBeNull();
  });

  it('marks a refused change on the row and in the panel copy, in words', async () => {
    const el = await mount({
      conflict: 'A change arrived for revision 1 while this state is at revision 2.',
    });
    expect(text(el.shadowRoot?.querySelector('.conflict'))).toContain('Change refused.');
    expect(text(el.shadowRoot?.querySelector('.conflict'))).toContain('revision 1');
    expect(text(rows(el)[1]?.querySelector('.row-conflict-word'))).toBe('Refused');
    expect(rows(el)[0]?.hasAttribute('data-conflict')).toBe(false);
    expect(el.shadowRoot?.querySelector('table')?.getAttribute('aria-describedby')).toBe(
      'state-panel-conflict',
    );
  });

  it('hides the conflict block entirely when nothing was refused', async () => {
    const el = await mount({ conflict: '' });
    expect(el.shadowRoot?.querySelector('.conflict')).toBeNull();
    expect(el.shadowRoot?.querySelector('table')?.hasAttribute('aria-describedby')).toBe(false);
  });

  it('puts the change history behind a disclosure that names how many there are', async () => {
    const el = await mount();
    const trigger = el.shadowRoot?.querySelector<HTMLButtonElement>('.history-trigger');
    expect(text(trigger)).toContain('Last 2 changes');
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
    expect(el.shadowRoot?.querySelector('.history-list')?.hasAttribute('hidden')).toBe(true);

    trigger?.click();
    await el.updateComplete;
    expect(trigger?.getAttribute('aria-expanded')).toBe('true');
    expect(el.shadowRoot?.querySelector('.history-list')?.hasAttribute('hidden')).toBe(false);
    expect(text(el.shadowRoot?.querySelector('.change-entry'))).toContain('/draft/title');
    expect(text(el.shadowRoot?.querySelector('.change-entry time'))).toBe('14:02');
  });

  it('omits the history affordance when there is no history to show', async () => {
    const el = await mount({ changes: [] });
    expect(el.shadowRoot?.querySelector('.history')).toBeNull();
  });

  it('is one tab stop, not one per row', async () => {
    const el = await mount();
    const grid = el.shadowRoot?.querySelector('table');
    expect(grid?.getAttribute('role')).toBe('grid');
    expect(grid?.querySelectorAll('[tabindex="0"]').length).toBe(1);
    expect(rows(el)[0]?.getAttribute('tabindex')).toBe('0');
  });

  it('walks the rows with the arrow keys, Home and End', async () => {
    const el = await mount();
    const press = async (key: string) => {
      const active = el.shadowRoot?.querySelector<HTMLElement>('tr.field[tabindex="0"]');
      active?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await el.updateComplete;
    };
    await press('ArrowDown');
    expect(rows(el)[1]?.getAttribute('tabindex')).toBe('0');
    await press('End');
    expect(rows(el)[3]?.getAttribute('tabindex')).toBe('0');
    // Wrapping in both directions: stepping off the last row lands on the first.
    await press('ArrowDown');
    expect(rows(el)[0]?.getAttribute('tabindex')).toBe('0');
    expect(el.shadowRoot?.querySelectorAll('[tabindex="0"]').length).toBe(1);
  });

  it('leaves a key it does not own to whatever contains it', async () => {
    const el = await mount();
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    rows(el)[0]?.dispatchEvent(event);
    await el.updateComplete;
    expect(event.defaultPrevented).toBe(false);
  });

  it('keeps the record on screen while loading, streaming and offline', async () => {
    for (const state of ['loading', 'streaming', 'offline'] as const) {
      const el = await mount({ state });
      expect(rows(el).length, state).toBe(4);
      expect(text(el.shadowRoot?.querySelector('.state-notice')), state).not.toBe('');
    }
  });

  it('replaces the record only when there is nothing left to show', async () => {
    const el = await mount({ fields: [], state: 'offline' });
    expect(rows(el).length).toBe(0);
    expect(text(el.shadowRoot?.querySelector('.state[data-kind="offline"] .state-title'))).toBe(
      'Showing the last known shared state',
    );
  });

  it('is empty, not blank, when a ready record holds nothing', async () => {
    const el = await mount({ fields: [], changes: [] });
    expect(text(el.shadowRoot?.querySelector('.state-title'))).toBe(
      'The shared state holds nothing yet',
    );
    expect(text(el.shadowRoot?.querySelector('.state-action'))).toBe('Send the first update');
  });

  it('is an error, not a partial record, when a row is malformed', async () => {
    const duplicate = await mount({
      fields: [FIELDS[0]!, { ...FIELDS[1]!, id: '/revision' }],
    });
    expect(text(duplicate.shadowRoot?.querySelector('.state-title'))).toBe(
      'Could not show the shared state',
    );

    const unnamed = await mount({ label: '  ' });
    expect(text(unnamed.shadowRoot?.querySelector('.state-title'))).toBe(
      'Could not show the shared state',
    );

    const broken = await mount({
      fields: [{ id: 'x', path: '', value: '1' } as unknown as StateField],
    });
    expect(text(broken.shadowRoot?.querySelector('.state-title'))).toBe(
      'Could not show the shared state',
    );
  });

  it('announces fresh changes on its own channel, and only while streaming', async () => {
    const el = await mount({ state: 'streaming', changes: [CHANGES[1]!] });
    const announcement = () => text(el.shadowRoot?.querySelector('.announcement'));
    // Mounting is context, not news.
    expect(announcement()).toBe('');

    el.changes = CHANGES;
    await el.updateComplete;
    expect(announcement()).toContain('/draft/title');
    expect(announcement()).toContain('added');

    // The wording can never repeat a state title, which is what keeps the two
    // persistent channels the only place a transition is announced (#96).
    for (const state of [...REQUIRED_STATES, 'ready'] as const) {
      expect(announcement()).not.toContain(StatePanelEntry.states[state]!.title);
    }
  });

  it('stays silent when the same history is re-assigned outside streaming', async () => {
    const el = await mount({ state: 'ready' });
    el.changes = [...CHANGES, { id: 'c1', path: '/draft/owner', change: 'removed', at: '14:00' }];
    await el.updateComplete;
    expect(text(el.shadowRoot?.querySelector('.announcement'))).toBe('');
  });

  it('carries no role on the visible state notice', async () => {
    const el = await mount({ state: 'offline' });
    const notice = el.shadowRoot?.querySelector('.state-notice');
    expect(notice?.hasAttribute('role')).toBe(false);
    // Exactly one live region in the ready-ish tree, and it is the one
    // carrying a DIFFERENT fact from the state copy.
    expect(el.shadowRoot?.querySelectorAll('[role="status"]:not(.surface-live-status)').length).toBe(1);
  });

  /**
   * The arrival notice must not be handed the designed BLOCK's box.
   *
   * `.state-notice` and `.state` are both one class, so the later `.state`
   * used to win on source order and give the inline notice the block's
   * `display: flex` and `padding: var(--aui-space-5, 24px) 0` -- 48px of vertical
   * padding on a 17px caption, measured in Chromium as this panel growing
   * 402px -> 447px in BOTH `loading` and `streaming`
   * (`tools/visual/geometry-stability.spec.ts`). That is the arrival-state
   * reflow that gate exists to stop: the record's rows move down the page at
   * the exact moment they are being read.
   *
   * happy-dom does no layout, so the height itself cannot be asserted here --
   * the browser gate owns that. What IS expressible without a browser is the
   * CASCADE that produced it, which is where the defect actually lived: walk
   * this component's own sheet in source order, keep the last rule that
   * `matches()` the element, and read the winner. A declaration-only
   * assertion would have passed throughout the defect, since every
   * declaration involved was individually correct.
   */
  describe('the arrival notice keeps the ready box', () => {
    type Declarations = Readonly<Record<string, string>>;

    type Rule = { readonly selectors: string; readonly body: string };

    /**
     * The sheet's UNCONDITIONAL rules, in source order.
     *
     * Comments go first and WHOLE-SHEET: one containing a comma or a brace
     * otherwise splits into fragments that are not selectors, and `matches()`
     * throws on them.
     *
     * At-rule blocks (`@media (forced-colors: active) { ... }`) are then
     * dropped ENTIRE rather than flattened. Flattening would let a
     * conditional declaration masquerade as the cascade winner on a viewer
     * who never gets that branch; dropping them also means a later lane may
     * add a conditional block to this sheet without this test having an
     * opinion about it.
     */
    function flatRules(sheet: string): Rule[] {
      const source = sheet.replace(/\/\*[\s\S]*?\*\//g, '');
      const rules: Rule[] = [];
      let prelude = '';
      let index = 0;
      while (index < source.length) {
        const char = source[index]!;
        if (char !== '{') {
          // A stray `}` closes an at-rule whose own block was consumed below.
          prelude = char === '}' ? '' : prelude + char;
          index += 1;
          continue;
        }
        let depth = 0;
        let close = index;
        while (close < source.length) {
          if (source[close] === '{') depth += 1;
          else if (source[close] === '}' && --depth === 0) break;
          close += 1;
        }
        expect(close, `unbalanced braces after ${prelude.trim()}`).toBeLessThan(source.length);
        if (!prelude.trim().startsWith('@')) {
          rules.push({ selectors: prelude, body: source.slice(index + 1, close) });
        }
        prelude = '';
        index = close + 1;
      }
      return rules;
    }

    const RULES = flatRules(styles);

    /** Last-matching-rule wins: every selector here is a single class. */
    function cascade(element: Element): Declarations {
      const winner: Record<string, string> = {};
      for (const { selectors, body } of RULES) {
        const matched = selectors
          .split(',')
          .map((selector) => selector.trim())
          .filter((selector) => selector !== '')
          .some((selector) => element.matches(selector));
        if (!matched) continue;
        for (const declaration of body.split(';')) {
          const colon = declaration.indexOf(':');
          if (colon < 0) continue;
          winner[declaration.slice(0, colon).trim()] = declaration.slice(colon + 1).trim();
        }
      }
      return winner;
    }

    it('reads this sheet as flat rules, so the cascade below is the real one', () => {
      // A parser that silently produced nothing would make every assertion
      // below vacuously true, which is the one way this test could pass while
      // the defect is back.
      expect(RULES.length).toBeGreaterThan(10);
      for (const rule of RULES) {
        expect(rule.body, rule.selectors.trim()).not.toContain('{');
      }
    });

    it('never lets the state BLOCK rule reach the inline notice', async () => {
      const el = await mount({ state: 'loading' });
      const notice = el.shadowRoot?.querySelector('.state-notice');
      expect(notice, 'loading renders the inline notice').toBeTruthy();

      const won = cascade(notice!);
      expect(won.display, 'the notice is an inline run beside the label, not a block').toBe(
        'inline-flex',
      );
      // The block's 24px band is the whole 44px of measured growth.
      expect(won.padding, 'the notice adds no vertical band to the label row').toBe('0');
      expect(won['flex-direction'], 'the notice never stacks like the block').toBeUndefined();
      // `.label` wraps, so an unshrunk notice takes a second row instead.
      expect(won.flex, 'the notice may not claim its full intrinsic width').toBe('none');
    });

    it('still gives the designed state block its own band', async () => {
      const el = await mount({ fields: [], state: 'offline' });
      const block = el.shadowRoot?.querySelector('.state[data-kind="offline"]');
      expect(block, 'an emptied offline panel renders the block').toBeTruthy();
      expect(block!.classList.contains('state-notice')).toBe(false);

      const won = cascade(block!);
      expect(won.display).toBe('flex');
      expect(won['flex-direction']).toBe('column');
      expect(won.padding).toBe('var(--aui-space-5, 24px) 0');
    });
  });
});
