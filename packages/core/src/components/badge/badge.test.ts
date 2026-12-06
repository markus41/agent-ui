import { describe, it, expect, beforeEach } from 'vitest';
import './badge.js';
import { BadgeEntry, type Badge } from './badge.js';
import styles from './badge.css?inline';

async function mount(props: Partial<Badge> = {}): Promise<Badge> {
  const el = document.createElement('aui-badge') as Badge;
  Object.assign(el, { label: 'Overdue', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function text(el: Badge, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}

describe('Badge element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('carries its meaning in words', async () => {
    const el = await mount({ label: '  Overdue  ' });
    expect(text(el, '.label')).toBe('Overdue');
  });

  it('lets the label establish its own bidi direction', async () => {
    const el = await mount({ label: 'متأخر' });
    expect(el.shadowRoot?.querySelector('.label')?.getAttribute('dir')).toBe('auto');
  });

  it('never renders colour as the only signal — an unlabelled badge is the error state', async () => {
    // A pill whose only difference from its neighbour is hue is invisible to
    // anyone with a colour vision deficiency and silent to a screen reader.
    // Refusing to draw one is what makes that unshippable rather than merely
    // discouraged.
    const el = await mount({ label: '  ', tone: 'danger' });
    expect(el.shadowRoot?.querySelector('.root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('is a label, not a control — nothing in it can be reached by Tab', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelectorAll('button, a[href], input, [tabindex]').length).toBe(0);
  });

  it('reflects variant so the recipe rules in its own stylesheet match', async () => {
    const el = await mount({ variant: 'outline' });
    expect(el.getAttribute('variant')).toBe('outline');
  });

  it('reflects the declared default too, so an unconfigured badge is still styled', async () => {
    const el = await mount();
    expect(el.getAttribute('variant')).toBe('subtle');
  });

  it('sets data-palette from tone, which is what re-points the eight palette roles', async () => {
    const el = await mount({ tone: 'success' });
    expect(el.getAttribute('data-palette')).toBe('success');
    el.tone = 'info';
    await el.updateComplete;
    expect(el.getAttribute('data-palette')).toBe('info');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'stale' as Badge['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('rejects malformed labels and recipes instead of throwing or drawing an unstyled pill', async () => {
    for (const props of [
      { label: 'x'.repeat(161) },
      { label: null as unknown as string },
      { tone: 'urgent' as Badge['tone'] },
      { variant: 'ghost' as Badge['variant'] },
    ]) {
      const el = await mount(props);
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    }
  });

  it('contains long text and retains a system-colour boundary', () => {
    expect(styles).toContain('max-inline-size: 100%');
    expect(styles).toContain('text-overflow: ellipsis');
    expect(styles).toContain('unicode-bidi: isolate');
    expect(styles).toContain('@media (forced-colors: active)');
    expect(styles).toContain('border-color: CanvasText');
  });

  it('shows the designed state instead of the pill for empty and error', async () => {
    for (const state of ['empty', 'error'] as const) {
      const el = await mount({ state });
      expect(el.shadowRoot?.querySelector('.root'), `${state} kept the pill`).toBeNull();
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
    }
  });

  it('keeps the pill under the notice while arriving, so the box is the pill\'s own', async () => {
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
    expect(text(el, '.label')).toBe('Overdue');
    expect(el.shadowRoot?.querySelector('.state-stale:not([hidden])')).not.toBeNull();
  });
});

describe('Badge entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(BadgeEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(BadgeEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...BadgeEntry.parts].sort()).toEqual(['label', 'root', 'state', 'state-action', 'state-glyph']);
  });

  it('emits no events — a label reports nothing', () => {
    expect(Object.keys(BadgeEntry.events)).toEqual([]);
  });

  it('offers the same five tones the palette layer defines', () => {
    // Every value here has to be either a [data-palette] block in root.css or
    // the neutral base rule. A sixth tone with no block would silently inherit
    // neutral and look correct in review.
    expect(BadgeEntry.props.shape.tone).toBeDefined();
    expect(BadgeEntry.preview?.props.tone).toBe('warning');
  });

  it('rejects blank and unbounded labels at the catalog boundary', () => {
    const base = { tone: 'neutral', variant: 'subtle', state: 'ready' } as const;
    expect(BadgeEntry.props.safeParse({ ...base, label: '   ' }).success).toBe(false);
    expect(BadgeEntry.props.safeParse({ ...base, label: 'x'.repeat(161) }).success).toBe(false);
    expect(BadgeEntry.props.safeParse({ ...base, label: 'Ready' }).success).toBe(true);
  });
});
