import { describe, it, expect, beforeEach } from 'vitest';
import './source-chips.js';
import { SourceChipsEntry, type SourceChips, type SourceRef } from './source-chips.js';

const SOURCES: readonly SourceRef[] = [
  { id: 'intake-folder', label: 'Intake folder', kind: 'folder', note: '12 documents' },
  { id: 'q3-board-pack', label: 'Q3 board pack.docx', kind: 'file', url: 'https://example.invalid/q3' },
  { id: 'renewal-thread', label: 'Renewal thread', kind: 'email', note: 'Northwind' },
  { id: 'onboarding-trail', label: 'Onboarding trail', kind: 'trail' },
];

async function mount(props: Partial<SourceChips> = {}): Promise<SourceChips> {
  const el = document.createElement('aui-source-chips') as SourceChips;
  Object.assign(el, { sources: SOURCES, label: 'Read from', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function chips(el: SourceChips): HTMLElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLElement>('.chip') ?? [])];
}

function overflow(el: SourceChips): HTMLButtonElement | null {
  return el.shadowRoot?.querySelector<HTMLButtonElement>('.overflow') ?? null;
}

function part(el: SourceChips, name: string): Element | null {
  return el.shadowRoot?.querySelector(`[part~='${name}']`) ?? null;
}

describe('SourceChips element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows one chip per source, labelled the way a person would name the file', async () => {
    const el = await mount();
    expect(chips(el).map((chip) => chip.querySelector('.chip-label')?.textContent?.trim())).toEqual([
      'Intake folder',
      'Q3 board pack.docx',
      'Renewal thread',
      'Onboarding trail',
    ]);
  });

  it('names the row for a screen reader, and omits the reference when unlabelled', async () => {
    const named = await mount();
    expect(part(named, 'chips')?.getAttribute('aria-labelledby')).toBe('source-label');

    const bare = await mount({ label: '' });
    expect(part(bare, 'chips')?.hasAttribute('aria-labelledby')).toBe(false);
    expect(part(bare, 'label')?.hasAttribute('hidden')).toBe(true);
  });

  it('reports which source was asked for, and nothing else', async () => {
    const el = await mount();
    const detail: unknown[] = [];
    el.addEventListener('aui-source-activated', (event) =>
      detail.push((event as CustomEvent).detail),
    );
    chips(el)[1]!.click();
    expect(detail).toEqual([{ id: 'q3-board-pack' }]);
  });

  it('never navigates: no chip is a link, even when its source carries a url', async () => {
    // The whole contract. Opening a source is the host application's decision —
    // it knows whether that means a tab, a preview, or a permission check.
    const el = await mount();
    expect(el.shadowRoot?.querySelectorAll('a').length).toBe(0);
    // A followable source is a button, never an anchor. An unfollowable one is
    // not a control at all -- see the inert-chip tests below.
    expect(chips(el)[1]?.tagName).toBe('BUTTON');
    expect(chips(el)[1]?.getAttribute('data-linked')).toBe('true');
    expect(chips(el)[3]?.getAttribute('data-linked')).toBe('false');
  });

  it('renders a source it cannot follow as a plain span, not a dead button', async () => {
    // THE DEFECT, stated as an assertion. `url` is optional, so an
    // unfollowable source is ordinary input -- and it used to arrive as a
    // focusable button that raised an activation the host had nothing to open.
    const el = await mount();

    expect(chips(el)[0]?.tagName).toBe('SPAN');
    expect(chips(el)[2]?.tagName).toBe('SPAN');
    expect(chips(el)[3]?.tagName).toBe('SPAN');

    // Still a chip in every way a consumer can style or read it.
    expect(chips(el)[0]?.getAttribute('part')).toBe('chip');
    expect(chips(el)[0]?.getAttribute('data-linked')).toBe('false');
    expect(chips(el)[0]?.querySelector('.chip-label')?.textContent?.trim())
      .toBe('Intake folder');
    expect(chips(el)[0]?.querySelector('.chip-note')?.textContent?.trim())
      .toBe('12 documents');
  });

  it('reports nothing when a source it cannot follow is clicked', async () => {
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-source-activated', (event) =>
      seen.push((event as CustomEvent).detail),
    );

    chips(el)[0]!.click();
    chips(el)[3]!.click();
    expect(seen).toEqual([]);

    // Positive control: the followable chip in the same row still reports, so
    // an empty list above cannot come from a listener that never attached.
    chips(el)[1]!.click();
    expect(seen).toEqual([{ id: 'q3-board-pack' }]);
  });

  it('keeps an unfollowable source out of the tab order', async () => {
    // Asserted through the tag rather than `tabIndex`: a span is not
    // focusable and a button is, by the platform's own rules, and the test
    // DOM does not model default tab indices faithfully enough to assert on
    // them. What this checks is that nothing puts the span BACK in.
    const el = await mount();
    expect(chips(el)[0]?.tagName).toBe('SPAN');
    expect(chips(el)[0]?.hasAttribute('tabindex')).toBe(false);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,bad',
    'blob:https://example.com/id',
    'file:///etc/passwd',
    'mailto:user@example.com',
    '//evil.example/path',
    'https://user:pass@example.com/',
    'http://[bad',
    '/bad%zz',
  ])('keeps an unsafe or malformed target inert: %s', async (url) => {
    const el = await mount({
      sources: [{ id: 'unsafe', label: 'Unsafe', kind: 'file', url }],
    });
    expect(el.shadowRoot?.querySelector('a')).toBeNull();
    expect(chips(el)[0]?.getAttribute('data-linked')).toBe('false');
    // "Inert" is the whole point of this case: an unsafe target is treated as
    // absent, so the chip is not a control either.
    expect(chips(el)[0]?.tagName).toBe('SPAN');
  });

  it.each([
    ['control', { ctrlKey: true }],
    ['command', { metaKey: true }],
    ['shift', { shiftKey: true }],
    ['alt', { altKey: true }],
  ])('keeps a %s-click host-controlled', async (_label, init) => {
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-source-activated', (event) =>
      seen.push((event as CustomEvent).detail),
    );
    chips(el)[1]!.dispatchEvent(
      new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init }),
    );
    expect(seen).toEqual([{ id: 'q3-board-pack' }]);
    expect(el.shadowRoot?.querySelector('a')).toBeNull();
  });

  it('collapses past max into a count of what is not shown', async () => {
    const el = await mount({ max: 2 });
    expect(chips(el)).toHaveLength(2);
    expect(overflow(el)?.textContent?.trim()).toBe('+2 more');
    expect(overflow(el)?.getAttribute('aria-expanded')).toBe('false');
  });

  it('reveals the rest when the overflow is pressed, without reporting anything', async () => {
    // "+2 more" that does nothing is a dead click, which is the defect this
    // whole set of components was built against.
    const el = await mount({ max: 2 });
    const reported: unknown[] = [];
    el.addEventListener('aui-source-activated', () => reported.push(true));

    overflow(el)!.click();
    await el.updateComplete;
    expect(chips(el)).toHaveLength(4);
    expect(overflow(el)?.textContent?.trim()).toBe('Show fewer');
    expect(overflow(el)?.getAttribute('aria-expanded')).toBe('true');

    overflow(el)!.click();
    await el.updateComplete;
    expect(chips(el)).toHaveLength(2);
    expect(reported).toEqual([]);
  });

  it('offers no overflow when everything already fits', async () => {
    const showAll = await mount();
    expect(overflow(showAll)).toBeNull();

    const roomToSpare = await mount({ max: 9 });
    expect(chips(roomToSpare)).toHaveLength(4);
    expect(overflow(roomToSpare)).toBeNull();
  });

  it('keeps the chips under the notice while arriving, so the box is the row\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): an unreachable spacer while loading, readable while streaming.
    const loading = await mount({ state: 'loading' });
    const spacer = part(loading, 'root')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(part(loading, 'state')?.getAttribute('data-kind')).toBe('loading');
    const streaming = await mount({ state: 'streaming' });
    expect(streaming.shadowRoot?.querySelector('.state-keep.state-reserved [part~="root"]')).not.toBeNull();
    expect(streaming.shadowRoot?.querySelector('.state-keep-content')?.hasAttribute('inert')).toBe(false);
  });

  it('draws a label bar over a row of chip bars while loading', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = part(el, 'state')?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-row > .sk-line').length).toBe(3);
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the chips already read while more are still arriving', async () => {
    const el = await mount({ state: 'streaming' });
    expect(part(el, 'root')).not.toBeNull();
    expect(chips(el).length).toBeGreaterThan(0);
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('streaming');
    expect(part(el, 'state')?.querySelector('.state-dots')).not.toBeNull();
  });

  it('keeps the chips under offline and marks them stale', async () => {
    const el = await mount({ state: 'offline' });
    expect(chips(el).length).toBeGreaterThan(0);
    expect(part(el, 'state')?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });

  it.each(['empty', 'error'] as const)('replaces the chips in the %s state', async (state) => {
    const el = await mount({ state });
    expect(part(el, 'root')).toBeNull();
    expect(part(el, 'state')?.querySelector('[part~="state-glyph"]')).not.toBeNull();
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'grounded' as SourceChips['state'] });
    expect(part(el, 'state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('SourceChips entry', () => {
  it.each([
    '/workspace',
    '../workspace',
    '?view=all',
    '#section',
    'https://example.com/path',
    'http://example.com/',
  ])('accepts a safe source target: %s', (url) => {
    expect(
      SourceChipsEntry.props.safeParse({
        sources: [{ id: 'safe', label: 'Safe', kind: 'file', url }],
        state: 'ready',
      }).success,
    ).toBe(true);
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,bad',
    'blob:https://example.com/id',
    'file:///etc/passwd',
    'mailto:user@example.com',
    '//evil.example/path',
    'https://user:pass@example.com/',
    'http://[bad',
    '/bad%zz',
  ])('rejects an unsafe or malformed source target: %s', (url) => {
    expect(
      SourceChipsEntry.props.safeParse({
        sources: [{ id: 'unsafe', label: 'Unsafe', kind: 'file', url }],
        state: 'ready',
      }).success,
    ).toBe(false);
  });

  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(SourceChipsEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(SourceChipsEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('reports an id and never a decision', () => {
    expect(Object.keys(SourceChipsEntry.events)).toEqual(['SourceActivated']);
    expect(Object.keys(SourceChipsEntry.events.SourceActivated!.detail.shape)).toEqual(['id']);
  });

  it('declares exactly the parts it emits', () => {
    expect([...SourceChipsEntry.parts].sort()).toEqual(['chip', 'chips', 'label', 'overflow', 'root', 'state', 'state-action', 'state-glyph']);
  });

  it('previews more sources than it shows, so the overflow is a reachable state', () => {
    const preview = SourceChipsEntry.props.parse(SourceChipsEntry.preview!.props);
    expect((preview.sources as unknown[]).length).toBeGreaterThan(preview.max as number);
  });
});
