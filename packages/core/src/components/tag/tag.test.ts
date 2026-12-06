import { describe, it, expect, beforeEach } from 'vitest';
import './tag.js';
import { TagEntry, type Tag } from './tag.js';
import styles from './tag.css?inline';

async function mount(props: Partial<Tag> = {}): Promise<Tag> {
  const el = document.createElement('aui-tag') as Tag;
  Object.assign(el, { label: 'Power BI', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function text(el: Tag, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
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

describe('Tag element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('finds the rules it asserts against — a missing selector would pass vacuously', () => {
    for (const selector of [':host', '.root', '.label', ":host([variant='outline']) .root"]) {
      expect(ruleBody(selector).trim(), selector).not.toBe('');
    }
  });

  it('files the thing beside it under the word it was given', async () => {
    const el = await mount({ label: '  Power BI  ' });
    expect(text(el, '.label')).toBe('Power BI');
  });

  it('lets the label establish its own bidi direction', async () => {
    const el = await mount({ label: 'تحليلات' });
    expect(el.shadowRoot?.querySelector('.label')?.getAttribute('dir')).toBe('auto');
  });

  it('resolves an empty label to error rather than drawing an outline that says nothing', async () => {
    const el = await mount({ label: '   ' });
    expect(el.shadowRoot?.querySelector('.root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('is a label, not a control — nothing in it can be reached by Tab', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelectorAll('button, a[href], input, [tabindex]').length).toBe(0);
  });

  it('reflects variant and size so the recipe rules in its own stylesheet match', async () => {
    const el = await mount({ variant: 'outline', size: 'sm' });
    expect(el.getAttribute('variant')).toBe('outline');
    expect(el.getAttribute('size')).toBe('sm');
  });

  it('reflects the declared defaults too, so an unconfigured tag is still styled', async () => {
    const el = await mount();
    expect(el.getAttribute('variant')).toBe('subtle');
    expect(el.getAttribute('size')).toBe('md');
  });

  // ---------------------------------------------------------------------------
  // Not a Badge, and not a StatusPill. All three are small words in small
  // boxes, so the difference has to be structural rather than a note somebody
  // reads. These four assertions are that structure.
  // ---------------------------------------------------------------------------

  it('has no tone, in any variant or size — a tag is content, and content is not urgent', async () => {
    for (const variant of ['solid', 'subtle', 'outline'] as const) {
      for (const size of ['sm', 'md'] as const) {
        const el = await mount({ variant, size });
        expect('tone' in el, `${variant}/${size}`).toBe(false);
        expect(el.getAttribute('data-palette'), `${variant}/${size}`).toBeNull();
      }
    }
  });

  it('reads no palette role at all, which is why a tone could not work even if one were added', () => {
    // Badge sets [data-palette] on its HOST and the token layer repoints eight
    // roles for that subtree. Nothing in this stylesheet reads one of those
    // roles, so there is nothing a palette could change. That is the mechanical
    // difference between the two components, not a stylistic one.
    expect(CSS).not.toContain('--aui-palette-');
  });

  it('renders no glyph — the second channel StatusPill needs, and a tag has nothing to signal with', async () => {
    // StatusPill carries a per-tone mark so five states stay distinguishable
    // with the colour removed. A tag has no tone to disambiguate, so a mark
    // would be decoration pretending to be information.
    const el = await mount();
    expect(el.shadowRoot?.querySelector('[aria-hidden="true"]')).toBeNull();
    expect(
      [...(el.shadowRoot?.querySelectorAll('[part]') ?? [])].map((n) => n.getAttribute('part')),
    ).toEqual(['root', 'label']);
  });

  it('is squarer than the pills, which is the fastest tell in a screenshot', () => {
    // The xs rung, not sm: the tokens README names the tag as --aui-radius-xs's
    // consumer, and the claim this test makes -- squarer than a pill -- is
    // stronger at 2px than it was at 4px, not weaker. Both pill rungs are
    // excluded, so a later drift back toward a rounded box still fails here.
    expect(ruleBody('.root')).toContain('--aui-radius-xs');
    expect(ruleBody('.root')).not.toContain('--aui-radius-lg');
    expect(ruleBody('.root')).not.toContain('--aui-radius-full');
  });

  // ---------------------------------------------------------------------------
  // Wrapping behaviour: a tag is almost never alone.
  // ---------------------------------------------------------------------------

  it('stays top-aligned in both layout contexts, so a wrapped row never drags its label down', () => {
    // Two independent mechanisms would otherwise pull a one-line label down
    // beside three wrapped lines of tags: baseline alignment in an inline
    // context, and the parent's align-items in a flex row.
    const host = ruleBody(':host');
    expect(host).toContain('vertical-align: top');
    expect(host).toContain('align-self: start');
  });

  it('never breaks its own words across lines — a row wraps between tags, not inside one', () => {
    expect(ruleBody('.label')).toContain('white-space: nowrap');
    expect(ruleBody(':host')).toContain('max-inline-size: 100%');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'stale' as Tag['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('rejects malformed labels and recipes instead of throwing or drawing an unstyled tag', async () => {
    for (const props of [
      { label: 'x'.repeat(161) },
      { label: null as unknown as string },
      { variant: 'ghost' as Tag['variant'] },
      { size: 'lg' as Tag['size'] },
    ]) {
      const el = await mount(props);
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    }
  });

  it('contains long text and retains a system-colour boundary', () => {
    expect(CSS).toContain('max-inline-size: 100%');
    expect(CSS).toContain('text-overflow: ellipsis');
    expect(CSS).toContain('unicode-bidi: isolate');
    expect(CSS).toContain('@media (forced-colors: active)');
    expect(CSS).toContain('border-color: CanvasText');
  });

  it('shows the designed state instead of the tag for empty and error', async () => {
    for (const state of ['empty', 'error'] as const) {
      const el = await mount({ state });
      expect(el.shadowRoot?.querySelector('.root'), `${state} kept the tag`).toBeNull();
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
    }
  });

  it('keeps the tag under the notice while arriving, so the box is the tag\'s own', async () => {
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

  it('draws a skeleton line while loading', async () => {
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.state-skeleton .sk-line')).not.toBeNull();
  });

  it('draws the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state-dots')).not.toBeNull();
  });

  it('keeps the last known label visible, stale-marked, while offline', async () => {
    const el = await mount({ state: 'offline' });
    expect(text(el, '.label')).toBe('Power BI');
    expect(el.shadowRoot?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });
});

describe('Tag entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(TagEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(TagEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...TagEntry.parts].sort()).toEqual(['label', 'root', 'state', 'state-action', 'state-glyph']);
  });

  it('declares EQUALS emits, in both directions, swept across every state', async () => {
    // Set equality, not "declared is a subset of emitted". Both halves fail
    // silently otherwise: a declared part nobody emits makes a consumer's
    // ::part() selector match nothing, with no error anywhere, and an emitted
    // part nobody declared becomes a contract nobody agreed to that the next
    // refactor breaks. `root` renders only in ready and `state` only in the
    // others, so no single state satisfies the declaration — the union across
    // states is the only honest subject.
    const emitted = new Set<string>();
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      const el = await mount({ state });
      for (const node of el.shadowRoot?.querySelectorAll('[part]') ?? []) {
        for (const token of (node.getAttribute('part') ?? '').split(/\s+/)) {
          if (token) emitted.add(token);
        }
      }
    }
    expect(emitted.size, 'no parts were observed in any shadow root').toBeGreaterThan(0);
    expect([...emitted].sort()).toEqual([...TagEntry.parts].sort());
  });

  it('requires the label and the state, and refuses a value outside a closed enum', () => {
    // A tag with no word is not a tag, and the schema is the only place a
    // declarative consumer learns that before rendering.
    expect(TagEntry.props.safeParse({ state: 'ready' }).success, 'label is optional').toBe(false);
    expect(TagEntry.props.safeParse({ label: 'Power BI' }).success, 'state is optional').toBe(false);
    expect(TagEntry.props.safeParse({ label: 'Power BI', state: 'ready' }).success).toBe(true);
    // variant and size really are optional — their defaults are the element's.
    expect(
      TagEntry.props.safeParse({
        label: 'Power BI',
        state: 'ready',
        variant: 'outline',
        size: 'sm',
      }).success,
    ).toBe(true);
    // "ghost" is a Button variant and "lg" a Button size. A tag that quietly
    // accepted either would fall back to its default and look correct in review.
    expect(
      TagEntry.props.safeParse({ label: 'Power BI', state: 'ready', variant: 'ghost' }).success,
    ).toBe(false);
    expect(TagEntry.props.safeParse({ label: 'Power BI', state: 'ready', size: 'lg' }).success).toBe(
      false,
    );
    expect(TagEntry.props.safeParse({ label: '   ', state: 'ready' }).success).toBe(false);
    expect(TagEntry.props.safeParse({ label: 'x'.repeat(161), state: 'ready' }).success).toBe(false);
  });

  it('emits no events and takes no children — a tag reports nothing and holds nothing', () => {
    expect(Object.keys(TagEntry.events)).toEqual([]);
    expect(TagEntry.acceptsChildren).toBe(false);
  });

  it('offers weight and size, and nothing that could be mistaken for a status', () => {
    // Named exhaustively rather than checking `tone` is absent: a denylist
    // would go blind the moment somebody added `severity` or `level` instead.
    expect(Object.keys(TagEntry.props.shape).sort()).toEqual([
      'label',
      'size',
      'state',
      'variant',
    ]);
  });

  it('tells a model where the line is, because the three components look alike', () => {
    // The description is prompt surface. A model choosing between Tag, Badge
    // and StatusPill has only this to go on, so the boundary has to be in it.
    expect(TagEntry.description).toContain('StatusPill');
    expect(TagEntry.description).toContain('Badge');
    expect(TagEntry.description).toContain('no tone');
  });
});
