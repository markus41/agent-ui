import { describe, it, expect, beforeEach } from 'vitest';
import './page-header.js';
import { PageHeaderEntry, type PageFact, type PageHeader } from './page-header.js';
import styles from './page-header.css?inline';

async function mount(props: Partial<PageHeader> = {}): Promise<PageHeader> {
  const el = document.createElement('aui-page-header') as PageHeader;
  Object.assign(el, { title: 'Integrations', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function text(el: PageHeader, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}

function emittedParts(el: PageHeader): string[] {
  return [...(el.shadowRoot?.querySelectorAll('[part]') ?? [])]
    .map((node) => node.getAttribute('part') ?? '')
    .sort();
}

/**
 * The declarations of one top-level rule in the authored stylesheet.
 *
 * Read from the CSS SOURCE rather than from a `<style>` in the shadow root:
 * Lit puts its styles in `adoptedStyleSheets` wherever the environment
 * supports them, so a test that queried `<style>` would silently find nothing
 * and every assertion below would pass over an empty string. This stylesheet
 * is flat — no nesting, no at-rules — so splitting on braces is exact.
 */
const CSS = styles.replace(/\/\*[\s\S]*?\*\//g, '');

function ruleBody(selector: string): string {
  for (const block of CSS.split('}')) {
    const [head, body] = block.split('{');
    if (head === undefined || body === undefined) continue;
    if (
      head
        .split(',')
        .map((part) => part.trim())
        .includes(selector)
    ) {
      return body;
    }
  }
  return '';
}

describe('PageHeader element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('finds the rules it asserts against — a missing selector would pass vacuously', () => {
    // Every stylesheet assertion below reads a rule by name. If a rename made
    // ruleBody return '', `not.toContain` would pass for the wrong reason and
    // the design law it encodes would stop being enforced silently.
    for (const selector of ['.root', '.title', '.meta', '.headline', '.eyebrow']) {
      expect(ruleBody(selector).trim(), selector).not.toBe('');
    }
  });

  it('names the page in the words it was given', async () => {
    const el = await mount({ title: 'Integrations' });
    expect(text(el, '.title')).toBe('Integrations');
  });

  it('renders the title at h2 by default — whether this page already has an h1 is the host\'s to know', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('.title')?.tagName.toLowerCase()).toBe('h2');
  });

  it('renders the title at the level the host chose', async () => {
    const el = await mount({ headingLevel: 'h4' });
    expect(el.shadowRoot?.querySelector('.title')?.tagName.toLowerCase()).toBe('h4');
    expect(text(el, '.title')).toBe('Integrations');
  });

  it('re-renders the heading as a new element when the level changes', async () => {
    // A heading that changed level in place would leave assistive technology
    // holding the level it was first told.
    const el = await mount({ headingLevel: 'h2' });
    const before = el.shadowRoot?.querySelector('.title');
    el.headingLevel = 'h3';
    await el.updateComplete;
    const after = el.shadowRoot?.querySelector('.title');
    expect(after?.tagName.toLowerCase()).toBe('h3');
    expect(after).not.toBe(before);
  });

  it('falls back to h2 for a level nobody defined rather than parsing it as markup', async () => {
    // The level is a prop, and a prop on this surface can arrive from a model.
    // The closed literal map is what makes an unrecognised value a missing key
    // instead of a tag.
    const el = await mount({ headingLevel: 'h7' as PageHeader['headingLevel'] });
    expect(el.shadowRoot?.querySelector('.title')?.tagName.toLowerCase()).toBe('h2');
  });

  it('sizes every heading level identically — the level is the outline, never the size', () => {
    // If h3 rendered smaller than h2, hosts would choose the level that looked
    // right rather than the one that is right, and the document outline would
    // drift under a page that still looked correct.
    // --aui-fs-heading, not --aui-fs-title: a page header IS the page
    // title, and the tokens README maps that rung to it. Every title in the
    // catalog used to resolve to --aui-fs-title, which is how the ramp ended
    // up with one heading size. The claim this test makes is unchanged -- ONE
    // size token for every level -- and the h1-h6 check below is what enforces
    // it, so the rung this line names may move again while the claim cannot.
    expect(ruleBody('.title')).toContain('--aui-fs-heading');
    expect(ruleBody('.title')).not.toContain('--aui-fs-title');
    const selectors = CSS.split('}')
      .map((block) => block.split('{')[0] ?? '')
      .join(' ');
    expect(selectors, 'a heading tag is styled by type somewhere').not.toMatch(/\bh[1-6]\b/);
  });

  it('puts the badges inline with the title, in the same band — not on a row of their own', async () => {
    const el = await mount({ badges: ['Draft', 'Read only'] });
    const title = el.shadowRoot?.querySelector('.title');
    const badges = el.shadowRoot?.querySelector('.badges');
    expect(badges?.parentElement).toBe(title?.parentElement);
    expect(ruleBody('.headline')).toContain('align-items: baseline');
    expect([...(badges?.querySelectorAll('.marker') ?? [])].map((n) => n.textContent?.trim())).toEqual([
      'Draft',
      'Read only',
    ]);
  });

  it('drops a wordless badge rather than drawing an empty pill', async () => {
    const el = await mount({ badges: ['Draft', '   ', ''] });
    expect(el.shadowRoot?.querySelectorAll('.marker').length).toBe(1);
  });

  it('bounds badges and meta facts before rendering model-authored arrays', async () => {
    const el = await mount({
      badges: [...Array.from({ length: 12 }, (_, index) => `Badge ${index}`), 'x'.repeat(65)],
      meta: [
        ...Array.from({ length: 16 }, (_, index) => ({ label: 'Run', value: String(index) })),
        { value: 'x'.repeat(257) },
      ],
    });
    expect(el.shadowRoot?.querySelectorAll('.marker')).toHaveLength(8);
    expect(el.shadowRoot?.querySelectorAll('.fact')).toHaveLength(12);
    expect(el.badges).toHaveLength(13);
    expect(el.meta).toHaveLength(17);
  });

  it('sets the meta row in monospace and the title in the display face', () => {
    // The mono is carrying meaning, not flavour: everything on the meta row is
    // a machine identifier a person may have to copy or compare character by
    // character, and a proportional face makes l, 1 and I the same shape.
    expect(ruleBody('.meta')).toContain('--aui-font-mono');
    expect(ruleBody('.meta')).not.toContain('--aui-font-sans');
    expect(ruleBody('.title')).toContain('--aui-font-display');
    expect(ruleBody('.title')).not.toContain('--aui-font-mono');
  });

  it('renders each meta fact as its label and its value', async () => {
    const el = await mount({
      meta: [
        { label: 'Branch', value: 'main' },
        { value: 'run-4821' },
      ],
    });
    const facts = [...(el.shadowRoot?.querySelectorAll('.fact') ?? [])];
    expect(facts.length).toBe(2);
    expect(facts[0]?.querySelector('.fact-label')?.textContent?.trim()).toBe('Branch');
    expect(facts[0]?.querySelector('.fact-label')?.hasAttribute('hidden')).toBe(false);
    expect(facts[0]?.querySelector('.fact-value')?.textContent?.trim()).toBe('main');
    // A fact with no label keeps the element and hides it, so the row is one
    // shape whether or not a given identifier was named.
    expect(facts[1]?.querySelector('.fact-label')?.hasAttribute('hidden')).toBe(true);
    expect(facts[1]?.querySelector('.fact-value')?.textContent?.trim()).toBe('run-4821');
  });

  it('hides the separator from a reader, so the row is not a bullet spoken between every fact', async () => {
    const el = await mount({ meta: [{ value: 'a' }, { value: 'b' }, { value: 'c' }] });
    const separators = [...(el.shadowRoot?.querySelectorAll('.fact-separator') ?? [])];
    expect(separators.length).toBe(3);
    for (const separator of separators) {
      expect(separator.getAttribute('aria-hidden')).toBe('true');
    }
    // Drawn between facts only: a leading bullet has nothing before it to
    // separate this fact from.
    expect(separators.map((node) => node.hasAttribute('hidden'))).toEqual([true, false, false]);
  });

  it('binds every meta value to its own element — the shape a template parser is known to shift', async () => {
    // A nested Lit template whose first node is a binding is mis-bound under
    // happy-dom: the leading child-part marker is dropped and every value in
    // the template slides one position along, so the label lands inside the
    // value element and the last value disappears. Verified 2026-08-18 against
    // the identical template under jsdom, which binds it correctly. This
    // asserts the values landed where they belong rather than merely that they
    // are present somewhere in the row.
    const el = await mount({
      meta: [
        { label: 'Repo', value: 'acme-widgets' },
        { label: 'Branch', value: 'main' },
        { value: 'run-4821' },
      ],
    });
    const facts = [...(el.shadowRoot?.querySelectorAll('.fact') ?? [])];
    expect(facts.map((f) => f.querySelector('.fact-value')?.textContent?.trim())).toEqual([
      'acme-widgets',
      'main',
      'run-4821',
    ]);
    expect(facts.map((f) => f.querySelector('.fact-label')?.textContent?.trim())).toEqual([
      'Repo',
      'Branch',
      '',
    ]);
    // Nothing nested inside a value: the shifted binding is what puts one
    // element inside another, and a text-only assertion would not see it.
    for (const fact of facts) {
      expect(fact.querySelector('.fact-value')?.childElementCount).toBe(0);
    }
  });

  it('drops a meta fact with no value — a label alone names nothing', async () => {
    const el = await mount({
      meta: [{ label: 'Branch', value: '  ' }, { value: 'main' }] as readonly PageFact[],
    });
    expect(el.shadowRoot?.querySelectorAll('.fact').length).toBe(1);
  });

  it('keeps every optional region in the tree and hides it, so ::part() never starts matching later', async () => {
    // A consumer who writes aui-page-header::part(meta) must not find that it
    // silently matches nothing until somebody happens to pass a fact.
    const el = await mount({ eyebrow: '', badges: [], meta: [] });
    for (const part of ['eyebrow', 'badges', 'meta']) {
      const node = el.shadowRoot?.querySelector(`[part="${part}"]`);
      expect(node, part).not.toBeNull();
      expect(node?.hasAttribute('hidden'), part).toBe(true);
    }
    expect(ruleBody('.eyebrow[hidden]')).toContain('display: none');
  });

  it('shows those regions once they hold something', async () => {
    const el = await mount({ eyebrow: 'Settings', badges: ['Draft'], meta: [{ value: 'main' }] });
    for (const part of ['eyebrow', 'badges', 'meta']) {
      expect(el.shadowRoot?.querySelector(`[part="${part}"]`)?.hasAttribute('hidden'), part).toBe(
        false,
      );
    }
    expect(text(el, '.eyebrow')).toBe('Settings');
  });

  it('omits unbounded optional text instead of mounting it into the header', async () => {
    const el = await mount({
      eyebrow: 'x'.repeat(161),
      badges: ['x'.repeat(65)],
      meta: [{ label: 'x'.repeat(65), value: 'main' }],
    });
    expect(el.shadowRoot?.querySelector('.eyebrow')?.hasAttribute('hidden')).toBe(true);
    expect(el.shadowRoot?.querySelector('.badges')?.hasAttribute('hidden')).toBe(true);
    expect(el.shadowRoot?.querySelector('.fact-label')?.hasAttribute('hidden')).toBe(true);
    expect(el.shadowRoot?.textContent).not.toContain('x'.repeat(65));
  });

  it('lets each host-authored text value establish its own bidi direction', async () => {
    const el = await mount({
      eyebrow: 'الإعدادات',
      title: 'عمليات التكامل',
      badges: ['مسودة'],
      meta: [{ label: 'الفرع', value: 'رئيسي' }],
    });
    for (const selector of ['.eyebrow', '.title', '.marker', '.fact-label', '.fact-value']) {
      expect(el.shadowRoot?.querySelector(selector)?.getAttribute('dir'), selector).toBe('auto');
    }
  });

  it('takes the host\'s own controls through a named actions slot, trailing in the same band', async () => {
    const el = await mount();
    const slot = el.shadowRoot?.querySelector('[part="actions"] slot');
    expect(slot?.getAttribute('name')).toBe('actions');
    expect(el.shadowRoot?.querySelector('[part="actions"]')?.parentElement?.className).toBe('band');
    expect(ruleBody('.actions')).toContain('margin-inline-start: auto');
  });

  it('draws no card of its own — a section is a header, a rule and rows', () => {
    // The page is already the card. A header that drew a second one produces
    // the double-bordered box every hand-rolled settings page ends up with.
    const root = ruleBody('.root');
    expect(root).toContain('border-block-end');
    expect(root).not.toContain('background');
    expect(root).not.toContain('box-shadow');
    expect(root).not.toContain('border-radius');
  });

  it('separates the three text ranks by ink rather than by type step', () => {
    // Same face, same weight, three inks. The eyebrow and the meta row both sit
    // at the caption step, so what tells them apart from the title is how much
    // ink they carry, not how big they are.
    expect(ruleBody('.title')).toContain('--aui-text,');
    expect(ruleBody('.meta')).toContain('--aui-text-soft');
    expect(ruleBody('.eyebrow')).toContain('--aui-text-muted');
  });

  it('resolves a header with no title to error, not to a heading with no name', async () => {
    const el = await mount({ title: '   ' });
    expect(el.shadowRoot?.querySelector('.root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('resolves an unbounded title to error instead of mounting it into the document outline', async () => {
    const el = await mount({ title: 'x'.repeat(513) });
    expect(el.shadowRoot?.querySelector('.root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(el.shadowRoot?.textContent).not.toContain('x'.repeat(513));
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'stale' as PageHeader['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('shows the designed state instead of the band for empty', async () => {
    const el = await mount({ state: 'empty' });
    expect(el.shadowRoot?.querySelector('.root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
  });

  it('keeps the band under the notice while arriving, so the box is the band\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): an unreachable spacer while loading, readable while streaming.
    const loading = await mount({ state: 'loading' });
    const spacer = loading.shadowRoot?.querySelector('.root')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    const streaming = await mount({ state: 'streaming' });
    expect(streaming.shadowRoot?.querySelector('.state-keep.state-reserved .root')).not.toBeNull();
    expect(streaming.shadowRoot?.querySelector('.state-keep-content')?.hasAttribute('inert')).toBe(false);
    expect(streaming.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('streaming');
  });

  it('hides a still-blank heading from the accessibility tree while streaming, rather than exposing an unnamed one', async () => {
    // `stateKind` only routes a blank title to `error` for `ready` — the
    // streaming copy itself says the title "may change before it settles",
    // so a host is expected to set `streaming` before a title has arrived.
    // `renderReady` then renders live as the reserved-box spacer with a
    // blank heading; without `aria-hidden` that heading would enter a
    // screen reader's headings list with no accessible name to read.
    const blank = await mount({ title: '', state: 'streaming' });
    const blankHeading = blank.shadowRoot?.querySelector('.title');
    expect(blankHeading?.getAttribute('aria-hidden')).toBe('true');

    // A title that HAS arrived, mid-stream, stays exposed and readable —
    // this only hides the still-empty case, not streaming itself.
    const arrived = await mount({ title: 'Integrations', state: 'streaming' });
    const arrivedHeading = arrived.shadowRoot?.querySelector('.title');
    expect(arrivedHeading?.hasAttribute('aria-hidden')).toBe(false);
    expect(arrivedHeading?.textContent?.trim()).toBe('Integrations');
  });

  it('draws the default one-line skeleton while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelectorAll('.sk-line')).toHaveLength(1);
  });

  it('keeps the band on screen under offline, with the stale marker beside it', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.root')).not.toBeNull();
    expect(text(el, '.title')).toBe('Integrations');
    expect(el.shadowRoot?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });

  it('is chrome, not a control — nothing in its own shadow root can be reached by Tab', async () => {
    const el = await mount({ badges: ['Draft'], meta: [{ value: 'main' }] });
    expect(el.shadowRoot?.querySelectorAll('button, a[href], input, [tabindex]').length).toBe(0);
  });

  it('emits exactly the parts it declares, across ready and the state block', async () => {
    const ready = await mount({ eyebrow: 'Settings', badges: ['Draft'], meta: [{ value: 'main' }] });
    expect(emittedParts(ready)).toEqual(['actions', 'badges', 'eyebrow', 'meta', 'root', 'title']);
    const loading = await mount({ state: 'loading' });
    expect(emittedParts(loading)).toEqual([
      'actions',
      'badges',
      'eyebrow',
      'meta',
      'root',
      'state',
      'state-glyph',
      'title',
    ]);
  });
});

describe('PageHeader entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(PageHeaderEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(PageHeaderEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...PageHeaderEntry.parts].sort()).toEqual([
      'actions',
      'badges',
      'eyebrow',
      'meta',
      'root',
      'state',
      'state-action',
      'state-glyph',
      'title',
    ]);
  });

  it('emits no events — a heading reports nothing', () => {
    expect(Object.keys(PageHeaderEntry.events)).toEqual([]);
  });

  it('accepts the host\'s own controls as children', () => {
    expect(PageHeaderEntry.acceptsChildren).toBe(true);
  });

  it('offers no tone anywhere — a badge in this band cannot carry one', () => {
    // The palette layer repoints its roles from [data-palette] in the DOCUMENT
    // tree, so a node inside this shadow root cannot claim its own palette. A
    // per-badge tone prop would render every badge identically and lie about it.
    expect(Object.keys(PageHeaderEntry.props.shape).sort()).toEqual([
      'badges',
      'eyebrow',
      'headingLevel',
      'meta',
      'state',
      'title',
    ]);
  });

  it('previews with every optional region filled, so a sweep over the preview sees every part', () => {
    // parts-contract mounts the preview payload. A preview with no eyebrow, no
    // badges and no meta would leave three declared parts unobserved and the
    // guard would accuse this component of promising what it never emits.
    const preview = PageHeaderEntry.preview?.props;
    expect(preview?.eyebrow).toBeTruthy();
    expect((preview?.badges as string[]).length).toBeGreaterThan(0);
    expect((preview?.meta as PageFact[]).length).toBeGreaterThan(0);
  });

  it('rejects aggregate and text payloads beyond the rendering bounds', () => {
    const base = { title: 'Integrations', state: 'ready' };
    expect(PageHeaderEntry.props.safeParse({ ...base, title: 'x'.repeat(513) }).success).toBe(false);
    expect(
      PageHeaderEntry.props.safeParse({ ...base, badges: Array(9).fill('Draft') }).success,
    ).toBe(false);
    expect(
      PageHeaderEntry.props.safeParse({
        ...base,
        meta: Array.from({ length: 13 }, (_, index) => ({ value: String(index) })),
      }).success,
    ).toBe(false);
  });

  it('keeps neutral qualifiers visible in forced colors', () => {
    expect(styles).toContain('@media (forced-colors: active)');
    expect(styles).toMatch(/@media \(forced-colors: active\)[\s\S]*?\.marker\s*\{[\s\S]*?outline:/);
  });
});
