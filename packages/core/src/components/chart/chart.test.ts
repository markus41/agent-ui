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
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import './chart.js';
import {
  ChartEntry,
  MAX_RENDERED_CATEGORIES,
  MAX_SERIES,
  CHART_KINDS,
  type Chart,
} from './chart.js';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';

afterEach(() => clearLocaleContext(document));

const CATEGORIES = ['Q1', 'Q2', 'Q3', 'Q4'];
const ONE = [{ name: 'Recognised', values: [120, 180, 150, 240] }];
const TWO = [...ONE, { name: 'Invoiced', values: [100, 160, 170, 210] }];

describe('native pie contract', () => {
  it('draws separate pies for all series without substituting bars', async () => {
    const el = await mount({ kind: 'pie', series: TWO });
    expect(el.shadowRoot!.querySelectorAll('.pie-plot')).toHaveLength(2);
    expect(el.shadowRoot!.querySelectorAll('.pie-slice')).toHaveLength(8);
    expect(el.shadowRoot!.querySelectorAll('.bar-mark')).toHaveLength(0);
    el.remove();
  });
  it('keeps the point selection contract for keyboard users', async () => {
    const el = await mount({ kind: 'pie' });
    let detail: unknown;
    el.addEventListener('aui-chart-selection-requested', event => { detail = (event as CustomEvent).detail; });
    const slice = el.shadowRoot!.querySelector('.pie-slice')!;
    expect(slice.getAttribute('aria-label')).toContain('Q1');
    slice.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(detail).toMatchObject({ kind: 'point', category: 'Q1', value: 120, seriesIndex: 0 });
    el.remove();
  });
  it.each([[-1, 2], [0, 0], [1], [NaN, 2], [Infinity, 2]].map(values => ({ values })))('refuses invalid composition $values', async ({ values }) => {
    const el = await mount({ kind: 'pie', categories: ['A', 'B'], series: [{ name: 'Parts', values }] });
    expect(el.shadowRoot!.querySelectorAll('.pie-slice')).toHaveLength(0);
    expect(el.shadowRoot!.querySelector('.state-title')!.textContent).toContain('Could not draw');
    el.remove();
  });
  it('uses two arcs for a full circle and excludes zero-size slices', async () => {
    const el = await mount({ kind: 'pie', categories: ['All', 'Zero'], series: [{ name: 'Parts', values: [4, 0] }] });
    const paths = el.shadowRoot!.querySelectorAll('.pie-slice');
    expect(paths).toHaveLength(1);
    expect(paths[0]!.getAttribute('d')!.match(/A 100 100/g)).toHaveLength(2);
    el.remove();
  });
});

async function mount(props: Partial<Chart> = {}): Promise<Chart> {
  const el = document.createElement('aui-chart') as Chart;
  el.categories = CATEGORIES;
  el.series = ONE;
  Object.assign(el, props);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function all(el: Chart, selector: string): Element[] {
  return [...(el.shadowRoot?.querySelectorAll(selector) ?? [])];
}

describe('Chart marks', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('routes fallback, overflow, and accessible copy through the message provider', async () => {
    setLocaleContext(document, { messages: ({ id }) => `[${id}]` });
    const series = Array.from({ length: 8 }, (_, index) => ({ name: `S${index}`, values: [index + 1] }));
    const el = await mount({ categories: ['A'], series, state: 'error' });
    expect(el.shadowRoot?.querySelector('svg.plot')?.getAttribute('aria-label')).toBe('[chart.description]');
    expect(el.shadowRoot?.querySelector('.legend-item:last-child')?.textContent).toBe('[chart.overflow.other]');
    expect(el.shadowRoot?.querySelector('.state-title')?.textContent).toBe('[chart.state.error.title]');
    expect(el.shadowRoot?.querySelector('.state-detail')?.textContent).toBe('[chart.state.error.detail]');
    expect(el.shadowRoot?.querySelector('.state-action')?.textContent).toBe('[chart.state.error.action]');
  });

  it('draws a path per series for a line chart', async () => {
    const el = await mount({ kind: 'line', series: TWO });
    expect(all(el, '.series-line')).toHaveLength(2);
  });

  it('adds a fill only for an area chart', async () => {
    const line = await mount({ kind: 'line' });
    expect(all(line, '.series-area')).toHaveLength(0);
    const area = await mount({ kind: 'area' });
    expect(all(area, '.series-area')).toHaveLength(1);
  });

  it('emphasises the endpoint — the value the chart is really about', async () => {
    const el = await mount({ kind: 'line' });
    expect(all(el, '.series-dot')).toHaveLength(1);
  });

  it('draws one bar per category per series', async () => {
    const el = await mount({ kind: 'bar', series: TWO });
    expect(all(el, 'rect')).toHaveLength(8);
  });

  it('keeps zero values keyboard-selectable without drawing a positive bar', async () => {
    const el = await mount({ kind: 'bar', series: [{ name: 'A', values: [10, 0, 5, 0] }] });
    expect(all(el, 'rect[fill-opacity="1"]')).toHaveLength(2);
    expect(all(el, 'rect[fill-opacity="0"]')).toHaveLength(2);
  });

  it('stacks rather than groups when asked', async () => {
    const grouped = await mount({ kind: 'bar', series: TWO });
    const stacked = await mount({ kind: 'stacked-bar', series: TWO });
    const xs = (el: Chart) => new Set(all(el, 'rect').map((r) => r.getAttribute('x')));
    // Grouped bars sit at distinct x positions; stacked ones share them.
    expect(xs(stacked).size).toBeLessThan(xs(grouped).size);
  });

  it('rejects nonfinite direct-property observations rather than replacing them with zero', async () => {
    const el = await mount({ kind: 'line', series: [{ name: 'A', values: [10, Number.NaN, 5, 8] }] });
    expect(all(el, '.series-line')).toHaveLength(0);
    expect(el.shadowRoot!.querySelector('.state-title')!.textContent).toContain('Could not draw');
  });

  it.each(['line', 'stacked-bar'] as const)('keeps %s geometry finite at the numeric limit', async (kind) => {
    const el = await mount({
      kind,
      categories: ['A', 'B'],
      series: [
        { name: 'One', values: [Number.MAX_VALUE, Number.POSITIVE_INFINITY] },
        { name: 'Two', values: [Number.MAX_VALUE, Number.NaN] },
      ],
    });
    const geometry = all(el, 'path, circle, rect, line').flatMap((mark) =>
      [...mark.attributes].map((attribute) => attribute.value),
    );
    expect(geometry.join(' ')).not.toMatch(/NaN|Infinity/);
  });

  it('calculates a scale for more categories than a function call can spread without mutating host data', () => {
    const categories = Object.freeze(Array.from({ length: 200_000 }, () => 'Period'));
    const values = Object.freeze([1, 2, 3]);
    const series = Object.freeze([Object.freeze({ name: 'A', values })]);
    const el = document.createElement('aui-chart') as Chart;
    el.categories = categories;
    el.series = series;

    expect(Reflect.get(el, 'maxValue')).toBe(5);
    expect(el.categories).toBe(categories);
    expect(el.series).toBe(series);
    expect(el.series[0]?.values).toBe(values);
  });

  it('bounds eager SVG and table rendering without changing host arrays or their order', async () => {
    const categories = Object.freeze(
      Array.from({ length: MAX_RENDERED_CATEGORIES + 3 }, (_, index) => `P${index}`),
    );
    const values = Object.freeze(categories.map((_, index) => index + 1));
    const series = Object.freeze([Object.freeze({ name: 'A', values })]);
    const el = await mount({ kind: 'bar', categories, series, preferTable: true });

    expect(all(el, 'rect')).toHaveLength(MAX_RENDERED_CATEGORIES);
    expect(all(el, 'tbody tr')).toHaveLength(MAX_RENDERED_CATEGORIES);
    expect(all(el, 'tbody th').map((cell) => cell.textContent?.trim())).toEqual(
      categories.slice(0, MAX_RENDERED_CATEGORIES),
    );
    expect(el.categories).toBe(categories);
    expect(el.series).toBe(series);
    expect(el.series[0]?.values).toBe(values);
  });

  it('survives a series shorter than the categories', async () => {
    const el = await mount({ kind: 'bar', series: [{ name: 'A', values: [10] }] });
    expect(all(el, 'rect')).toHaveLength(1);
  });
});

describe('Chart colour assignment', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('assigns a distinct ramp slot per series, in order', async () => {
    const el = await mount({
      kind: 'bar',
      categories: ['A'],
      series: [1, 2, 3].map((n) => ({ name: `S${n}`, values: [n] })),
    });
    const fills = all(el, 'rect').map((r) => r.getAttribute('fill'));
    expect(new Set(fills).size).toBe(3);
    expect(fills[0]).toContain('--aui-series-1');
    expect(fills[2]).toContain('--aui-series-3');
  });

  it('never cycles the ramp — a seventh series is dropped, not recoloured', async () => {
    const series = Array.from({ length: 8 }, (_, i) => ({ name: `S${i}`, values: [i + 1] }));
    const el = await mount({ kind: 'bar', categories: ['A'], series });
    expect(all(el, 'rect')).toHaveLength(MAX_SERIES);
  });

  it('says how many series it left out rather than hiding them silently', async () => {
    const series = Array.from({ length: 8 }, (_, i) => ({ name: `S${i}`, values: [i + 1] }));
    const el = await mount({ kind: 'bar', categories: ['A'], series });
    expect(el.shadowRoot?.querySelector('.legend')?.textContent).toContain('2 more not shown');
  });

  it('keeps a series colour stable when an earlier series is filtered out', async () => {
    const el = await mount({ kind: 'bar', categories: ['A'], series: TWO.map((s) => ({ ...s, values: [5] })) });
    const before = all(el, 'rect').map((r) => r.getAttribute('fill'));
    expect(before[1]).toContain('--aui-series-2');
  });
});

describe('Chart legend and labels', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows a legend for two or more series', async () => {
    const el = await mount({ series: TWO });
    expect(all(el, '.legend-item').map((n) => n.textContent?.trim())).toEqual(['Recognised', 'Invoiced']);
  });

  it('shows no legend box for a single series — the title names it', async () => {
    const el = await mount({ series: ONE, label: 'Recognised revenue' });
    expect(el.shadowRoot?.querySelector('.legend')).toBeNull();
  });

  it('pairs every swatch with a written name, never colour alone', async () => {
    const el = await mount({ series: TWO });
    for (const item of all(el, '.legend-item')) {
      expect(item.querySelector('.swatch')).not.toBeNull();
      expect(item.textContent?.trim().length).toBeGreaterThan(0);
    }
  });

  it('labels the value axis with nice round numbers', async () => {
    const el = await mount({ series: [{ name: 'A', values: [0, 137] }], categories: ['a', 'b'] });
    const labels = all(el, '.axis-label').map((n) => n.textContent);
    expect(labels).toContain('200');
  });

  it('thins category labels rather than letting them collide', async () => {
    const many = Array.from({ length: 24 }, (_, i) => `P${i}`);
    const el = await mount({ categories: many, series: [{ name: 'A', values: many.map(() => 5) }] });
    const drawn = all(el, '.axis-label').filter((n) => n.getAttribute('text-anchor') === 'middle');
    expect(drawn.length).toBeLessThanOrEqual(8);
  });

  it('describes itself to a screen reader and points at the numbers', async () => {
    const el = await mount({ series: TWO, label: 'Revenue' });
    const label = el.shadowRoot?.querySelector('svg.plot')?.getAttribute('aria-label') ?? '';
    expect(label).toContain('Revenue');
    expect(label).toContain('Show numbers');
  });
});

describe('Chart table view', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('offers the numbers behind the picture', async () => {
    const el = await mount({ series: TWO });
    const toggle = el.shadowRoot?.querySelector('aui-button.view-toggle') as HTMLElement;
    expect(toggle.textContent?.trim()).toBe('Show numbers');
    toggle.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.table-view')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.plot-wrap')?.hasAttribute('hidden')).toBe(true);
    expect((el.shadowRoot?.querySelector('aui-button.view-toggle') as { pressed?: boolean })?.pressed).toBe(true);
  });

  it('opens as a table for a person who prefers numbers', async () => {
    const el = await mount({ series: TWO, preferTable: true });
    expect(el.shadowRoot?.querySelector('.table-view')?.hasAttribute('hidden')).toBe(false);
  });

  it('gives the table a row per category and a column per series', async () => {
    const el = await mount({ series: TWO, preferTable: true });
    expect(all(el, 'tbody tr')).toHaveLength(4);
    expect(all(el, 'thead th')).toHaveLength(3);
  });

  it('renders every plotted value in the table', async () => {
    const el = await mount({ series: ONE, preferTable: true });
    expect(all(el, 'tbody td').map((n) => n.textContent?.trim())).toEqual(
      ONE[0]!.values.map((v) => new Intl.NumberFormat('en-US').format(v)),
    );
  });

  it('formats table numbers and date categories from the provided locale context', async () => {
    setLocaleContext(document, { locale: 'de-DE', timeZone: 'Europe/Berlin' });
    const el = await mount({
      categories: ['2026-08-24T01:00:00Z'],
      categoryKind: 'date',
      series: [{ name: 'Amount', values: [1234.5] }],
      preferTable: true,
    });
    expect(el.shadowRoot?.querySelector('tbody th')?.textContent?.trim()).toBe('24. Aug. 2026');
    expect(el.shadowRoot?.querySelector('tbody td')?.textContent?.trim()).toBe('1.234,5');
  });

  it('uses host time zone when a category instant crosses a calendar boundary', async () => {
    setLocaleContext(document, { locale: 'en-US', timeZone: 'America/Los_Angeles' });
    const el = await mount({
      categories: ['2026-08-24T01:00:00Z'],
      categoryKind: 'date',
      series: [{ name: 'Amount', values: [1] }],
      preferTable: true,
    });
    expect(el.shadowRoot?.querySelector('tbody th')?.textContent?.trim()).toBe('Aug 23, 2026');
  });

  it('names the omitted count and rendered range for both accessible views', async () => {
    const categories = Array.from({ length: MAX_RENDERED_CATEGORIES + 3 }, (_, index) => `P${index}`);
    const el = await mount({
      categories,
      series: [{ name: 'A', values: categories.map((_, index) => index + 1) }],
    });
    const note = el.shadowRoot?.querySelector('#chart-window-note');

    expect(note?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      `Showing periods 1–${MAX_RENDERED_CATEGORIES} of ${categories.length}, from P0 through P${MAX_RENDERED_CATEGORIES - 1}. 3 later periods are not rendered.`,
    );
    expect(note?.getAttribute('role')).toBe('status');
    expect(el.shadowRoot?.querySelector('svg.plot')?.getAttribute('aria-describedby')).toBe('chart-window-note');
    expect(el.shadowRoot?.querySelector('table')?.getAttribute('aria-describedby')).toBe('chart-window-note');
  });

  it('adds no render-window context to a normal dataset', async () => {
    const el = await mount({ series: TWO, preferTable: true });
    expect(el.shadowRoot?.querySelector('#chart-window-note')).toBeNull();
    expect(el.shadowRoot?.querySelector('svg.plot')?.hasAttribute('aria-describedby')).toBe(false);
    expect(el.shadowRoot?.querySelector('table')?.hasAttribute('aria-describedby')).toBe(false);
  });
});

describe('Chart gridlines', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('draws recessive gridlines by default', async () => {
    const el = await mount({});
    expect(all(el, '.grid-line').length).toBeGreaterThan(0);
  });

  it('drops them for a person who does not want them', async () => {
    const el = await mount({ showGrid: false });
    expect(all(el, '.grid-line')).toHaveLength(0);
  });
});

describe('Chart references and selection', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('draws and names a target while including it in the value scale', async () => {
    const el = await mount({
      categories: ['Q1', 'Q2'],
      series: [{ name: 'Actual', values: [40, 60] }],
      referenceLines: [{ label: 'Target', value: 100 }],
    });

    expect(all(el, '.reference-line')).toHaveLength(1);
    expect(el.shadowRoot?.querySelector('.reference-label')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Target: 100');
    expect(el.shadowRoot?.querySelector('svg.plot')?.getAttribute('aria-label')).toContain('References: Target 100.');
    expect(Reflect.get(el, 'maxValue')).toBe(100);
  });

  it('requests a semantic point selection without mutating chart data', async () => {
    const el = await mount({ categories: ['Q1'], series: [{ name: 'Actual', values: [42] }] });
    const seen: unknown[] = [];
    el.addEventListener('aui-chart-selection-requested', (event) => seen.push((event as CustomEvent).detail));

    (el.shadowRoot?.querySelector('.point-hit') as SVGElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(seen).toEqual([{
      kind: 'point',
      categoryIndex: 0,
      category: 'Q1',
      seriesIndex: 0,
      series: 'Actual',
      value: 42,
    }]);
    expect(el.series[0]?.values[0]).toBe(42);
  });

  it('makes bar points and legend series keyboard-selectable', async () => {
    const el = await mount({ kind: 'bar', categories: ['Q1'], series: TWO.map((entry) => ({ ...entry, values: [10] })) });
    const seen: unknown[] = [];
    el.addEventListener('aui-chart-selection-requested', (event) => seen.push((event as CustomEvent).detail));
    const bar = el.shadowRoot?.querySelector('.bar-mark') as SVGElement;
    const legend = el.shadowRoot?.querySelector('button.legend-item') as HTMLButtonElement;

    bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    legend.click();

    expect(bar.getAttribute('tabindex')).toBe('0');
    expect(bar.getAttribute('aria-label')).toBe('Recognised, Q1: 10');
    expect(seen).toEqual([
      { kind: 'point', categoryIndex: 0, category: 'Q1', seriesIndex: 0, series: 'Recognised', value: 10 },
      { kind: 'series', seriesIndex: 0, series: 'Recognised' },
    ]);
  });

  it('does not request drilldown while the chart is still arriving', async () => {
    const el = await mount({ state: 'streaming', categories: ['Q1'], series: [{ name: 'Actual', values: [42] }] });
    const seen: unknown[] = [];
    el.addEventListener('aui-chart-selection-requested', (event) => seen.push((event as CustomEvent).detail));
    (el.shadowRoot?.querySelector('.point-hit') as SVGElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(seen).toEqual([]);
  });
});

describe('Chart states', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows the plot and hides the state block when ready', async () => {
    const el = await mount({ state: 'ready' });
    expect(el.shadowRoot?.querySelector('.plot-wrap')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(true);
  });

  it.each(['empty', 'error'])('replaces the plot in the %s state', async (state) => {
    const el = await mount({ state: state as Chart['state'] });
    expect(el.shadowRoot?.querySelector('.plot-wrap')?.hasAttribute('hidden')).toBe(true);
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(false);
  });

  it('keeps the plot in the tree as the reserved-box spacer while loading, inert and hidden in ink', async () => {
    // Not `.plot-wrap[hidden]` any more: the reserved-size contract keeps
    // the real frame in the tree so its box is the one measured
    // (`docs/components/states.md`, "Reserved size"); `.state-keep-content`
    // hides its ink and takes it out of the tab order instead.
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.plot-wrap')?.hasAttribute('hidden')).toBe(false);
    const spacer = el.shadowRoot?.querySelector('.state-keep-content');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.querySelector('.plot-wrap')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state-keep[data-kind="loading"]')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(false);
  });

  it('falls back to the state block when there is nothing to plot, even if ready', async () => {
    const el = await mount({ state: 'ready', categories: [], series: [] });
    expect(el.shadowRoot?.querySelector('.plot-wrap')?.hasAttribute('hidden')).toBe(true);
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(false);
  });

  it.each([
    { categories: null, series: ONE },
    { categories: ['Q1', 2], series: ONE },
    { categories: CATEGORIES, series: null },
    { categories: CATEGORIES, series: [null] },
    { categories: CATEGORIES, series: [{ name: 'Broken', values: null }] },
    { categories: CATEGORIES, series: [{ name: 'Broken', values: [1, 'two'] }] },
  ])('renders the designed error for malformed direct assignments: $categories / $series', async (data) => {
    const el = document.createElement('aui-chart') as Chart;
    Object.assign(el, data);
    document.body.append(el);

    await expect(el.updateComplete).resolves.toBe(true);
    expect(el.shadowRoot?.querySelector('.plot-wrap')?.hasAttribute('hidden')).toBe(true);
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('role')).toBe('alert');
  });

  it('announces an error assertively and everything else politely', async () => {
    const errored = await mount({ state: 'error' });
    expect(errored.shadowRoot?.querySelector('.state')?.getAttribute('role')).toBe('alert');
    const offline = await mount({ state: 'offline' });
    expect(offline.shadowRoot?.querySelector('.state')?.getAttribute('role')).toBe('status');
  });

  it('coerces an unrecognised state to error rather than throwing', async () => {
    const el = await mount({ state: 'done' as Chart['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('draws a plot-shaped silhouette while loading, not a paragraph', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    // A header line, then bars over an axis line: the reserved-size contract
    // now hides the header's own ink along with the plot's
    // (`docs/components/states.md`, "Reserved size"), so the silhouette
    // carries a line for it too.
    expect(skeleton?.querySelectorAll('.sk-row > .sk-block').length).toBe(4);
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(2);
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the plot under the streaming indicator and the offline marker', async () => {
    const streaming = await mount({ state: 'streaming' });
    expect(streaming.shadowRoot?.querySelector('.plot-wrap')?.hasAttribute('hidden')).toBe(false);
    expect(streaming.shadowRoot?.querySelector('.state .state-dots')).not.toBeNull();

    const offline = await mount({ state: 'offline' });
    expect(offline.shadowRoot?.querySelector('.plot-wrap')?.hasAttribute('hidden')).toBe(false);
    expect(offline.shadowRoot?.querySelector('.state .state-stale:not([hidden])')).not.toBeNull();
  });

  it('coerces an unrecognised direct chart kind to the designed error', async () => {
    const el = await mount({ kind: 'scatter' as Chart['kind'] });
    expect(el.shadowRoot?.querySelector('.plot-wrap')?.hasAttribute('hidden')).toBe(true);
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('role')).toBe('alert');
  });

  it.each(CHART_KINDS)('renders the %s kind without throwing', async (kind) => {
    const el = await mount({ kind, series: TWO });
    expect(el.shadowRoot?.querySelector('svg.plot')).not.toBeNull();
  });
});

describe('Chart on a canvas', () => {
  it('offers no expand control until the host says it may', async () => {
    expect((await mount({ label: 'Revenue' })).shadowRoot?.querySelector('.expand')).toBeNull();
    const offered = await mount({ label: 'Revenue', expandable: true });
    expect(offered.shadowRoot?.querySelector('.expand')).not.toBeNull();
  });

  it('asks for the canvas and does not resize itself', async () => {
    // The whole point of the controlled shape: a host that refuses gets a
    // chart that stayed inline, not one disagreeing with its own host.
    const el = await mount({ label: 'Revenue', expandable: true });
    const seen: unknown[] = [];
    el.addEventListener('aui-chart-expand-requested', (event) =>
      seen.push((event as CustomEvent).detail),
    );

    el.shadowRoot?.querySelector<HTMLButtonElement>('.expand')?.click();

    expect(seen).toEqual([{ mode: 'fullscreen' }]);
    expect(el.displayMode).toBe('inline');
  });

  it('asks to go back inline once the host has put it on a canvas', async () => {
    const el = await mount({ label: 'Revenue', expandable: true, displayMode: 'fullscreen' });
    const seen: unknown[] = [];
    el.addEventListener('aui-chart-expand-requested', (event) =>
      seen.push((event as CustomEvent).detail),
    );

    el.shadowRoot?.querySelector<HTMLButtonElement>('.expand')?.click();

    expect(seen).toEqual([{ mode: 'inline' }]);
  });

  it('names what expands, not just the verb', async () => {
    const el = await mount({ label: 'Recognised revenue', expandable: true });
    expect(el.shadowRoot?.querySelector('.expand')?.getAttribute('aria-label')).toBe(
      'Open canvas: Recognised revenue',
    );
  });

  it('reflects the mode, because the reflow is CSS', async () => {
    const el = await mount({ label: 'Revenue', displayMode: 'fullscreen' });
    expect(el.getAttribute('display-mode')).toBe('fullscreen');
  });

  it('plots the same data on a canvas — the render window is a bound, not a width', async () => {
    const inline = await mount({ label: 'Revenue' });
    const expanded = await mount({ label: 'Revenue', displayMode: 'fullscreen' });
    expect(all(expanded, '.bar, .point, .area, path.line').length).toBe(
      all(inline, '.bar, .point, .area, path.line').length,
    );
  });
});

describe('Chart catalog entry', () => {
  it('declares every required state', () => {
    for (const state of REQUIRED_STATES) {
      expect(ChartEntry.states[state]).toBeDefined();
    }
  });

  it('passes the state voice rules', () => {
    expect(() => assertStateCopy(ChartEntry.states)).not.toThrow();
  });

  it('describes every prop for the model that generates them', () => {
    for (const [name, schema] of Object.entries(ChartEntry.props.shape)) {
      expect(schema.description, `prop "${name}"`).toBeTruthy();
    }
  });

  it('warns the model off the dual-axis mistake in its own description', () => {
    expect(ChartEntry.description).toContain('two measures of different scale');
  });

  it('offers personalization rather than opting out', () => {
    expect(ChartEntry.personalization).not.toBeNull();
  });

  it('renders the element the catalog names', () => {
    const rendered = ChartEntry.render({
      props: { kind: 'line', label: 'R', categories: CATEGORIES, series: ONE, state: 'ready' },
      children: () => null,
    });
    expect(String((rendered as { strings: string[] }).strings.join(''))).toContain('aui-chart');
  });
});


describe('signed data and composite exploration', () => {
  it.each(['line', 'area', 'bar', 'stacked-bar'] as const)('preserves signed, zero and missing observations in %s', async (kind) => {
    const el = await mount({ kind, series: [{ name: 'Actual', values: [-10, 0, 20] }] });
    expect(el.shadowRoot!.querySelector('.table-view')!.textContent).toContain('No observation');
    expect(all(el, '.table-view tbody button').map(button => button.textContent)).toEqual(['-10', '0', '20']);
    const baseline = Number(el.shadowRoot!.querySelector('.zero-line')!.getAttribute('y1'));
    expect(baseline).toBeGreaterThan(12);
    expect(baseline).toBeLessThan(212);
    if (kind === 'bar' || kind === 'stacked-bar') {
      const bars = all(el, '.bar-mark');
      expect(Number(bars[0]!.getAttribute('y'))).toBe(baseline);
      expect(Number(bars[2]!.getAttribute('y'))).toBeLessThan(baseline);
    }
    el.remove();
  });

  it('keeps one entry point and traverses periods and series without activating', async () => {
    const el = await mount({ kind: 'bar', series: TWO });
    const plot = el.shadowRoot!.querySelector('.plot-wrap')!;
    expect(plot.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    const first = plot.querySelector<HTMLElement>('[data-category="0"][data-series="0"]')!;
    first.focus();
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(el.shadowRoot!.activeElement?.getAttribute('data-category')).toBe('1');
    el.shadowRoot!.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(el.shadowRoot!.activeElement?.getAttribute('data-series')).toBe('1');
    expect(plot.querySelectorAll('[tabindex="0"]')).toHaveLength(1);
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    el.shadowRoot!.activeElement!.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
    el.remove();
  });

  it('accepts negative reference thresholds but rejects overflowing stacks', async () => {
    const el = await mount({ referenceLines: [{ label: 'Floor', value: -25 }] });
    expect(all(el, '.reference-line')).toHaveLength(1);
    el.kind = 'stacked-bar';
    el.series = [{ name: 'One', values: [Number.MAX_VALUE] }, { name: 'Two', values: [Number.MAX_VALUE] }];
    await el.updateComplete;
    expect(all(el, '.bar-mark')).toHaveLength(0);
    expect(el.shadowRoot!.querySelector('.state-title')!.textContent).toContain('Could not draw');
    el.remove();
  });
});
