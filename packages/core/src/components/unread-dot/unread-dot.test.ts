import { describe, it, expect, beforeEach } from 'vitest';
import type { CSSResult } from 'lit';
import './unread-dot.js';
import { UnreadDotEntry, UnreadDot } from './unread-dot.js';

async function mount(props: Partial<UnreadDot> = {}): Promise<UnreadDot> {
  const el = document.createElement('aui-unread-dot') as UnreadDot;
  Object.assign(el, { label: '3 unread', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function root(el: UnreadDot): Element | null {
  return el.shadowRoot?.querySelector('[part="root"]') ?? null;
}

/**
 * The component's own stylesheet, as authored, with the prose taken out.
 *
 * Comments are documentation, not declarations — the same reason
 * tools/guards/token-coverage.ts strips them before matching.
 */
const SHEET = (UnreadDot.styles as CSSResult[]).at(-1)!.cssText.replace(/\/\*[\s\S]*?\*\//g, '');

/**
 * The declaration body of one rule, by its exact selector list.
 *
 * Exact, not "contains": `.root` and `.root[data-bare]` are the two forms this
 * mark takes, and a loose match reads one for the other.
 */
function ruleBody(selector: string): string | null {
  const wanted = selector.replace(/\s+/g, ' ').trim();
  for (const match of SHEET.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (match[1]!.replace(/\s+/g, ' ').trim() === wanted) return match[2]!;
  }
  return null;
}

describe('UnreadDot element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('draws the number when there is one', async () => {
    const el = await mount({ count: 3 });
    expect(root(el)?.textContent?.trim()).toBe('3');
  });

  it('draws a bare dot when there is no number', async () => {
    const el = await mount();
    expect(root(el)?.textContent?.trim()).toBe('');
    expect(root(el)?.hasAttribute('data-bare')).toBe(true);
  });

  it('is not a bare dot once it has a number to draw', async () => {
    const el = await mount({ count: 3 });
    expect(root(el)?.hasAttribute('data-bare')).toBe(false);
  });

  it.each([
    [0, '0'],
    [1, '1'],
    [9, '9'],
    [10, '9+'],
    [128, '9+'],
  ])('draws %p as %j', async (count, expected) => {
    const el = await mount({ count });
    expect(root(el)?.textContent?.trim()).toBe(expected);
  });

  it.each([[-1], [3.7], [Number.NaN], [Number.POSITIVE_INFINITY], [Number.MAX_SAFE_INTEGER + 1]])(
    'resolves %p to error because it is not a finite non-negative safe integer',
    async (count) => {
      const el = await mount({ count });
      expect(root(el)).toBeNull();
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    },
  );

  it('carries its meaning in words even as a bare dot', async () => {
    // The whole point of the component. A dot with no label is colour used as
    // the only signal: invisible in greyscale, silent to a screen reader.
    const el = await mount({ label: '3 unread' });
    expect(root(el)?.hasAttribute('data-bare')).toBe(true);
    expect(root(el)?.getAttribute('role')).toBe('img');
    expect(root(el)?.getAttribute('aria-label')).toBe('3 unread');
  });

  it('carries the same label when it draws a number', async () => {
    const el = await mount({ count: 3 });
    expect(root(el)?.getAttribute('aria-label')).toBe('3 unread');
  });

  it('normalizes its accessible label and isolates the visual count direction', async () => {
    const el = await mount({ count: 12, label: '  12 غير مقروءة  ' });
    expect(root(el)?.getAttribute('aria-label')).toBe('12 غير مقروءة');
    expect(root(el)?.getAttribute('dir')).toBe('auto');
    expect(root(el)?.querySelector('.count')?.getAttribute('dir')).toBe('ltr');
    expect(root(el)?.querySelector('.count')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('reads once, not twice — the digits are decoration under role="img"', async () => {
    // role="img" makes the descendants presentational, so a reader hears the
    // label alone rather than "3" followed by "3 unread".
    const el = await mount({ count: 3 });
    expect(root(el)?.getAttribute('role')).toBe('img');
    expect(root(el)?.getAttribute('aria-label')).toBe('3 unread');
  });

  it('leaves the true number to the label when the mark abbreviates', async () => {
    // The mark can only fit two characters; the label is the caller's and is
    // never rewritten, so nobody is told there are nine when there are twelve.
    const el = await mount({ count: 12, label: '12 unread' });
    expect(root(el)?.textContent?.trim()).toBe('9+');
    expect(root(el)?.getAttribute('aria-label')).toBe('12 unread');
  });

  it('never renders an unlabelled mark — a wordless dot is the error state', async () => {
    const el = await mount({ label: '   ', count: 3 });
    expect(root(el)).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('rejects non-string and unbounded labels without throwing', async () => {
    for (const label of [null as unknown as string, 'x'.repeat(161)]) {
      const el = await mount({ label, count: 3 });
      expect(root(el)).toBeNull();
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    }
  });

  it('coerces an unrecognised state to error rather than rendering a blank mark', async () => {
    const el = await mount({ state: 'unread' as UnreadDot['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('shows the designed state instead of the mark for empty and error', async () => {
    for (const state of ['empty', 'error'] as const) {
      const el = await mount({ state });
      expect(root(el), `${state} kept the mark`).toBeNull();
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
    }
  });

  it('keeps the mark under the live indicator while streaming, so its corner and its size hold', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): a mark that is out of flow keeps its corner as well as its box.
    const el = await mount({ state: 'streaming' });
    expect(root(el)?.closest('.state-keep.state-reserved')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state-keep-content')?.hasAttribute('inert')).toBe(false);
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('streaming');
  });

  it('is not a control — nothing in it can be reached by Tab', async () => {
    const el = await mount({ count: 3 });
    expect(el.shadowRoot?.querySelectorAll('button, a[href], input, [tabindex]').length).toBe(0);
  });

  it('draws one capsule the size of the mark while loading, laid over the mark itself', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the real mark stays in flow as the spacer, so the silhouette's
    // percentage width now has a definite box to fill -- the mark's own 16px
    // -- where a fixed 32px circle was twice the size of what it stood for.
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.state-keep.state-reserved .state-skeleton .sk-line')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state-skeleton .sk-circle')).toBeNull();
    const spacer = el.shadowRoot?.querySelector('.state-keep-content');
    expect(spacer?.querySelector('[role="img"]')).not.toBeNull();
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
  });

  it('draws the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state-dots')).not.toBeNull();
  });

  it('keeps the last known count visible, stale-marked, while offline', async () => {
    const el = await mount({ state: 'offline', count: 3, label: '3 unread' });
    expect(root(el)).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.count')?.textContent?.trim()).toBe('3');
    expect(el.shadowRoot?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });
});

describe('UnreadDot placement', () => {
  it('takes no room from the thing it marks', () => {
    // Laid out in flow, the mark would widen its row the moment a message
    // arrived and every row after it would shift while someone was reading.
    // State is encoded on this one glyph; the row never moves.
    expect(ruleBody(':host')).toContain('position: absolute');
  });

  it('pins itself to a corner with logical insets, so it survives RTL', () => {
    const host = ruleBody(':host');
    expect(host).toContain('inset-block-start');
    expect(host).toContain('inset-inline-end');
    expect(host).not.toContain('right:');
  });

  it('changes only its own size between the two forms', () => {
    // The dot and the numbered mark are the same mark. If the bare rule also
    // re-pointed colour or radius they would be two designs that happen to
    // share a file, and one would drift.
    const bare = ruleBody('.root[data-bare]');
    expect(bare).not.toBeNull();
    for (const property of ['color', 'background', 'border-radius', 'box-shadow', 'position']) {
      expect(bare, `the bare-dot rule declares ${property}`).not.toContain(property);
    }
  });

  it('keeps a system-colour outline and text value when forced colours remove fills', () => {
    const forced = SHEET.slice(SHEET.indexOf('@media (forced-colors: active)'));
    expect(forced).toContain('forced-color-adjust: none');
    expect(forced).toContain('color: CanvasText');
    expect(forced).toContain('background: Canvas');
    expect(forced).toMatch(/border:\s*var\(--aui-border-width-hairline,\s*1px\) solid CanvasText/);
    expect(forced).toContain('box-shadow: none');
  });
});

describe('UnreadDot entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(UnreadDotEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(UnreadDotEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...UnreadDotEntry.parts].sort()).toEqual(['root', 'state', 'state-action', 'state-glyph']);
  });

  it('emits no events — a mark reports nothing', () => {
    expect(Object.keys(UnreadDotEntry.events)).toEqual([]);
  });

  it('requires the label, so no payload can produce a wordless mark', () => {
    expect(UnreadDotEntry.props.safeParse({ count: 3, state: 'ready' }).success).toBe(false);
    expect(
      UnreadDotEntry.props.safeParse({ label: '3 unread', count: 3, state: 'ready' }).success,
    ).toBe(true);
    expect(UnreadDotEntry.props.safeParse({ label: '   ', state: 'ready' }).success).toBe(false);
    expect(UnreadDotEntry.props.safeParse({ label: 'x'.repeat(161), state: 'ready' }).success).toBe(
      false,
    );
  });

  it('accepts only finite non-negative safe integer counts', () => {
    const base = { label: 'Unread', state: 'ready' as const };
    for (const count of [-1, 3.7, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      expect(UnreadDotEntry.props.safeParse({ ...base, count }).success, String(count)).toBe(false);
    }
    expect(UnreadDotEntry.props.safeParse({ ...base, count: Number.MAX_SAFE_INTEGER }).success).toBe(
      true,
    );
  });

  it('previews a labelled mark, never a bare colour', () => {
    expect(String(UnreadDotEntry.preview?.props.label).trim()).not.toBe('');
  });

  it('emits every declared part from its own preview payload', async () => {
    // The same equality the parts-contract guard asserts catalog-wide, pinned
    // here so this component fails at its own test rather than only in the
    // sweep it has not been registered into yet.
    const host = document.createElement('div');
    document.body.append(host);
    const el = document.createElement('aui-unread-dot') as UnreadDot;
    Object.assign(el, UnreadDotEntry.preview!.props);
    host.append(el);
    await el.updateComplete;

    const emitted = [...el.shadowRoot!.querySelectorAll('[part]')].map((n) =>
      n.getAttribute('part'),
    );
    expect(emitted.sort()).toEqual(['root']);
    host.remove();
  });
});
