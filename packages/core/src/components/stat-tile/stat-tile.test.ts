/**
 * Runs under jsdom, not the repo-wide happy-dom.
 *
 * happy-dom drops comment nodes when parsing markup inside <svg>, and Lit's
 * bindings ARE comment markers — so every mark rendered as a sibling after
 * </svg> with its attributes unbound. The component is correct (verified in
 * Chrome); the parser is not. Pinning these two suites to a DOM that parses
 * foreign content properly is what lets them assert on real geometry rather
 * than on node counts that pass either way.
 */
// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import './stat-tile.js';
import { StatTileEntry, type StatTile } from './stat-tile.js';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import { setLocaleContext } from '../../localization.js';

async function mount(props: Partial<StatTile> = {}): Promise<StatTile> {
  const el = document.createElement('aui-stat-tile') as StatTile;
  Object.assign(el, { label: 'Metric', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function text(el: StatTile, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}

describe('StatTile figure', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('groups a numeric figure for reading', async () => {
    const el = await mount({ label: 'Backlog', value: 1284000 });
    expect(text(el, '.value')).toBe((1284000).toLocaleString());
  });

  it('abbreviates for a person who prefers it', async () => {
    const el = await mount({ value: 1284000, compactValue: true });
    expect(text(el, '.value')).not.toBe((1284000).toLocaleString());
    expect(text(el, '.value').length).toBeLessThan(8);
  });

  it('leaves a small number alone even when abbreviating', async () => {
    const el = await mount({ value: 42, compactValue: true });
    expect(text(el, '.value')).toBe('42');
  });

  it('shows a pre-formatted string exactly as given', async () => {
    const el = await mount({ value: '4.2 : 1' });
    expect(text(el, '.value')).toBe('4.2 : 1');
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'renders an honest error instead of the non-finite figure %s',
    async (value) => {
      const el = await mount({ value });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
      expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(true);
      expect(text(el, '.value')).toBe('');
    },
  );

  it('rejects blank or unbounded headline text instead of mounting it into the page', async () => {
    const blank = await mount({ value: '   ' });
    expect(blank.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');

    const oversized = await mount({ value: 'x'.repeat(257) });
    expect(oversized.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(oversized.shadowRoot?.textContent).not.toContain('x'.repeat(257));
  });

  it('keeps the figure live region stable while a value updates', async () => {
    const el = await mount({ value: 12 });
    const region = el.shadowRoot?.querySelector('.figure');
    expect(region?.getAttribute('aria-live')).toBe('polite');
    expect(region?.getAttribute('aria-atomic')).toBe('true');

    el.value = 13;
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.figure')).toBe(region);
    expect(text(el, '.value')).toBe('13');
  });

  it('lets each host-authored text value establish its own bidi direction', async () => {
    const el = await mount({ label: 'الإيرادات', value: '١٢', unit: 'يوم', caption: 'هذا الشهر' });
    for (const selector of ['.label', '.value', '.unit', '.caption']) {
      expect(el.shadowRoot?.querySelector(selector)?.getAttribute('dir')).toBe('auto');
    }
  });

  it('shows the unit and caption when given', async () => {
    const el = await mount({ value: 12, unit: 'days', caption: 'vs. last quarter' });
    expect(text(el, '.unit')).toBe('days');
    expect(text(el, '.caption')).toBe('vs. last quarter');
  });
});

describe('StatTile delta polarity', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it.each([
    ['up-is-good', 8.2, 'success'],
    ['up-is-good', -8.2, 'danger'],
    ['up-is-bad', 8.2, 'danger'],
    ['up-is-bad', -8.2, 'success'],
    ['neutral', 8.2, 'neutral'],
    ['neutral', -8.2, 'neutral'],
  ])('%s with %s%% reads as %s', async (polarity, delta, tone) => {
    const el = await mount({ delta, polarity: polarity as StatTile['polarity'] });
    expect(el.shadowRoot?.querySelector('.delta')?.getAttribute('data-tone')).toBe(tone);
  });

  it('treats no change as neutral whatever the polarity', async () => {
    const el = await mount({ delta: 0, polarity: 'up-is-bad' });
    expect(el.shadowRoot?.querySelector('.delta')?.getAttribute('data-tone')).toBe('neutral');
  });

  it('carries direction in a glyph as well as the colour', async () => {
    const up = await mount({ delta: 4 });
    expect(text(up, '.delta')).toContain('↑');
    const down = await mount({ delta: -4 });
    expect(text(down, '.delta')).toContain('↓');
  });

  it('spells the direction out for a screen reader', async () => {
    const el = await mount({ delta: -4.25 });
    expect(text(el, '.delta .sr-only')).toBe('down 4.3%');
  });

  it('shows no delta at all when there is nothing to compare against', async () => {
    const el = await mount({ value: 10 });
    expect(el.shadowRoot?.querySelector('.delta')).toBeNull();
  });

  it('shows no delta for a nonsensical value rather than "NaN%"', async () => {
    const el = await mount({ delta: Number.NaN });
    expect(el.shadowRoot?.querySelector('.delta')).toBeNull();
  });
});

describe('StatTile sparkline', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('draws a line, a fill and an emphasised endpoint', async () => {
    const el = await mount({ trend: [3, 5, 4, 9] });
    expect(el.shadowRoot?.querySelector('.spark-line')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.spark-fill')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.spark-end')).not.toBeNull();
  });

  it('produces finite coordinates for a flat series instead of NaN', async () => {
    const el = await mount({ trend: [7, 7, 7, 7] });
    const d = el.shadowRoot?.querySelector('.spark-line')?.getAttribute('d') ?? '';
    expect(d).not.toContain('NaN');
    expect(d.length).toBeGreaterThan(0);
  });

  it('keeps extreme finite inputs finite and bounds the rendered trend window', async () => {
    const trend = Array.from({ length: 10_000 }, (_, index) =>
      index % 2 === 0 ? Number.MAX_VALUE : -Number.MAX_VALUE,
    );
    const el = await mount({ trend });
    const d = el.shadowRoot?.querySelector('.spark-line')?.getAttribute('d') ?? '';
    expect(d).not.toMatch(/NaN|Infinity/);
    expect(d.match(/[ML]/g)).toHaveLength(120);
  });

  it('draws nothing from a single point — one value is not a trend', async () => {
    const el = await mount({ trend: [5] });
    expect(el.shadowRoot?.querySelector('.spark')).toBeNull();
  });

  it('draws nothing when there is no trend at all', async () => {
    const el = await mount({ value: 1 });
    expect(el.shadowRoot?.querySelector('.spark')).toBeNull();
  });

  it('is hidden for a person who has turned it off', async () => {
    const el = await mount({ trend: [1, 2, 3], showTrend: false });
    expect(el.shadowRoot?.querySelector('.spark')).toBeNull();
  });

  it('is hidden from assistive technology — the figure already says it', async () => {
    const el = await mount({ trend: [1, 2, 3] });
    expect(el.shadowRoot?.querySelector('.spark')?.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('StatTile states', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows the figure and hides the state block when ready', async () => {
    const el = await mount({ value: 5, state: 'ready' });
    expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(true);
  });

  it.each(['empty', 'error'])('replaces the figure in the %s state', async (state) => {
    const el = await mount({ value: 5, state: state as StatTile['state'] });
    expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(true);
  });

  it('keeps the figure under the notice while loading, so the box is the tile\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the figure stays in the tree as an unreachable spacer rather
    // than a hidden body the silhouette then displaces.
    const el = await mount({ value: 5, state: 'loading' });
    expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(false);
    const spacer = el.shadowRoot?.querySelector('.label')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
  });

  it('keeps a stale figure visible while offline rather than reading as zero', async () => {
    const el = await mount({ value: 5, state: 'offline' });
    expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(false);
  });

  it('draws the missing figure while loading, and never a second label line', async () => {
    const el = await mount({ value: 5, state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    // The real label stays on screen in every state, so the silhouette stands
    // in for the body alone: the figure, then the caption line under it.
    expect(text(el, '.label')).toBe('Metric');
    expect(skeleton?.querySelectorAll('.sk-block').length).toBe(1);
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(1);
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the figure while streaming and shows the live indicator', async () => {
    const el = await mount({ value: 5, state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(false);
    expect(text(el, '.value')).toBe('5');
    expect(el.shadowRoot?.querySelector('.state .state-dots')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state-keep.state-reserved .label')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state-keep-content')?.hasAttribute('inert')).toBe(false);
  });

  it('marks the stale figure with the offline dot, not the tone alone', async () => {
    const el = await mount({ value: 5, state: 'offline' });
    expect(el.shadowRoot?.querySelector('.state .state-stale:not([hidden])')).not.toBeNull();
  });

  it('announces an error assertively and everything else politely', async () => {
    const errored = await mount({ state: 'error' });
    expect(errored.shadowRoot?.querySelector('.state')?.getAttribute('role')).toBe('alert');
    const loading = await mount({ state: 'loading' });
    expect(loading.shadowRoot?.querySelector('.state')?.getAttribute('role')).toBe('status');
  });

  it('coerces an unrecognised state to error rather than throwing', async () => {
    const el = await mount({ state: 'done' as StatTile['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('localizes state and screen-reader copy without replacing authored labels', async () => {
    const el = await mount({ label: 'Backlog', delta: -4.25 });
    setLocaleContext(el, { messages: ({ id }) => `translated:${id}` });
    await el.updateComplete;
    expect(text(el, '.label')).toBe('Backlog');
    expect(text(el, '.delta .sr-only')).toBe('translated:statTile.delta.down');

    el.state = 'error';
    await el.updateComplete;
    expect(text(el, '.state-title')).toBe('translated:statTile.state.error.title');
    expect(text(el, '.state-action')).toBe('translated:statTile.state.error.action');
  });
});

describe('StatTile catalog entry', () => {
  it('declares every required state', () => {
    for (const state of REQUIRED_STATES) {
      expect(StatTileEntry.states[state]).toBeDefined();
    }
  });

  it('passes the state voice rules', () => {
    expect(() => assertStateCopy(StatTileEntry.states)).not.toThrow();
  });

  it('describes every prop for the model that generates them', () => {
    for (const [name, schema] of Object.entries(StatTileEntry.props.shape)) {
      expect(schema.description, `prop "${name}"`).toBeTruthy();
    }
  });

  it('offers personalization rather than opting out', () => {
    expect(StatTileEntry.personalization).not.toBeNull();
  });

  it('renders the element the catalog names', () => {
    const rendered = StatTileEntry.render({
      props: { label: 'Backlog', value: 10, state: 'ready' },
      children: () => null,
    });
    expect(String((rendered as { strings: string[] }).strings.join(''))).toContain('aui-stat-tile');
  });

  it('rejects non-finite numbers and aggregate/text payloads beyond the rendering bounds', () => {
    const base = { label: 'Backlog', value: 10, state: 'ready' };
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(StatTileEntry.props.safeParse({ ...base, value }).success).toBe(false);
    }
    expect(StatTileEntry.props.safeParse({ ...base, label: 'x'.repeat(161) }).success).toBe(false);
    expect(StatTileEntry.props.safeParse({ ...base, value: 'x'.repeat(257) }).success).toBe(false);
    expect(StatTileEntry.props.safeParse({ ...base, trend: Array(121).fill(1) }).success).toBe(false);
  });
});
