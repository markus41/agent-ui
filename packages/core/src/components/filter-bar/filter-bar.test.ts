import { describe, it, expect, beforeEach } from 'vitest';
import './filter-bar.js';
import {
  FilterBarEntry,
  MAX_FILTER_OPTIONS,
  type FilterBar,
  type FilterOption,
} from './filter-bar.js';

const QUEUES: readonly FilterOption[] = [
  { id: 'all', label: 'Everything', count: 24 },
  { id: 'attention', label: 'Needs a look', count: 3, tone: 'warning' },
  { id: 'filed', label: 'Filed', count: 21, tone: 'success' },
  { id: 'pinned', label: 'Pinned', count: 0 },
];

async function mount(props: Partial<FilterBar> = {}): Promise<FilterBar> {
  const el = document.createElement('aui-filter-bar') as FilterBar;
  Object.assign(el, { options: QUEUES, selected: 'attention', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function pills(el: FilterBar): HTMLButtonElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.option') ?? [])];
}

function tabIndexes(el: FilterBar): string[] {
  return pills(el).map((pill) => pill.getAttribute('tabindex') ?? '');
}

function selections(el: FilterBar): unknown[] {
  const seen: unknown[] = [];
  el.addEventListener('aui-filter-selected', (event) => seen.push((event as CustomEvent).detail));
  return seen;
}

async function press(el: FilterBar, index: number, key: string): Promise<void> {
  pills(el)[index]?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  await el.updateComplete;
}

describe('FilterBar element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is a radiogroup of radios, not a tablist', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('.root')?.getAttribute('role')).toBe('radiogroup');
    expect(pills(el).map((pill) => pill.getAttribute('role'))).toEqual([
      'radio',
      'radio',
      'radio',
      'radio',
    ]);
    expect(el.shadowRoot?.querySelector('[role="tablist"], [role="tab"]')).toBeNull();
  });

  it('marks exactly the picked filter as checked', async () => {
    const el = await mount({ selected: 'filed' });
    expect(pills(el).map((pill) => pill.getAttribute('aria-checked'))).toEqual([
      'false',
      'false',
      'true',
      'false',
    ]);
  });

  it('names the group, so the bar is not an unlabelled row of radios', async () => {
    const el = await mount({ label: 'Filter the intake queue' });
    expect(el.shadowRoot?.querySelector('.root')?.getAttribute('aria-label')).toBe(
      'Filter the intake queue',
    );
  });

  it('keeps EXACTLY ONE tab stop, and puts it on the picked filter', async () => {
    // One tab stop is the whole roving contract: zero strands the bar from the
    // keyboard, and more than one is not roving at all. It is also the
    // condition a11y-harness#isRovingCompositeMember checks before permitting
    // a negative tabindex anywhere in this catalog.
    const el = await mount({ selected: 'filed' });
    expect(tabIndexes(el)).toEqual(['-1', '-1', '0', '-1']);
    expect(tabIndexes(el).filter((value) => value === '0')).toHaveLength(1);
  });

  it('still keeps one tab stop when the selection matches no filter', async () => {
    // Legitimate before anyone has picked, and after a filter is removed from
    // under them. A bar Tab cannot reach would be worse than the fifteen tab
    // stops the roving index replaced.
    const el = await mount({ selected: 'gone' });
    expect(tabIndexes(el)).toEqual(['0', '-1', '-1', '-1']);
    expect(pills(el).every((pill) => pill.getAttribute('aria-checked') === 'false')).toBe(true);
  });

  it('moves the tab stop when the host accepts the requested selection', async () => {
    const el = await mount({ selected: 'all' });
    el.addEventListener('aui-filter-selected', (event) => {
      el.selected = (event as CustomEvent<{ id: string }>).detail.id;
    });
    expect(tabIndexes(el)).toEqual(['0', '-1', '-1', '-1']);
    pills(el)[3]?.click();
    await el.updateComplete;
    expect(tabIndexes(el)).toEqual(['-1', '-1', '-1', '0']);
  });

  it('draws a count of zero as "0" rather than dropping it', async () => {
    // `count && …` is the bug: it renders every count except the one that says
    // this filter is empty, which then looks identical to a filter that never
    // counted at all.
    const el = await mount();
    expect(pills(el)[3]?.querySelector('.count')?.textContent?.trim()).toBe('0');
  });

  it('draws no count element for a filter that carries no count', async () => {
    const el = await mount({ options: [{ id: 'all', label: 'Everything' }], selected: 'all' });
    expect(pills(el)[0]?.querySelector('.count')).toBeNull();
  });

  it('drops every count when the surface asks for none', async () => {
    const el = await mount({ showCounts: false });
    expect(el.shadowRoot?.querySelectorAll('.count').length).toBe(0);
    expect(pills(el)[3]?.textContent?.trim()).toBe('Pinned');
  });

  it('draws a dot only for a filter with a tone', async () => {
    const el = await mount();
    expect(pills(el).map((pill) => pill.querySelector('.dot') !== null)).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect(pills(el)[1]?.getAttribute('data-tone')).toBe('warning');
    expect(pills(el)[0]?.hasAttribute('data-tone')).toBe(false);
  });

  it('requests the filter without mutating host-controlled selection', async () => {
    const el = await mount({ selected: 'all' });
    const seen = selections(el);
    pills(el)[1]?.click();
    await el.updateComplete;
    expect(seen).toEqual([{ id: 'attention' }]);
    expect(el.selected).toBe('all');
  });

  it('reports nothing when the filter did not change', async () => {
    // The event exists to make a consumer re-query. Re-querying for a filter
    // nobody moved is work nobody asked for.
    const el = await mount({ selected: 'attention' });
    const seen = selections(el);
    pills(el)[1]?.click();
    await el.updateComplete;
    expect(seen).toEqual([]);
  });

  it.each([
    ['ArrowRight', 1, 'filed'],
    ['ArrowDown', 1, 'filed'],
    ['ArrowLeft', 1, 'all'],
    ['ArrowUp', 1, 'all'],
    ['Home', 2, 'all'],
    ['End', 0, 'pinned'],
  ])('%s from index %i picks "%s"', async (key, from, expected) => {
    const el = await mount({ selected: QUEUES[from as number]?.id ?? '' });
    const seen = selections(el);
    el.addEventListener('aui-filter-selected', (event) => {
      el.selected = (event as CustomEvent<{ id: string }>).detail.id;
    });
    await press(el, from as number, key as string);
    expect(el.selected).toBe(expected);
    expect(seen).toEqual([{ id: expected }]);
  });

  it('wraps at both ends rather than stopping', async () => {
    const el = await mount({ selected: 'pinned' });
    el.addEventListener('aui-filter-selected', (event) => {
      el.selected = (event as CustomEvent<{ id: string }>).detail.id;
    });
    await press(el, 3, 'ArrowRight');
    expect(el.selected).toBe('all');
    await press(el, 0, 'ArrowLeft');
    expect(el.selected).toBe('pinned');
  });

  it('reverses horizontal arrow movement in RTL without changing host order', async () => {
    const el = await mount({ selected: 'attention', dir: 'rtl' });
    const seen = selections(el);
    await press(el, 1, 'ArrowRight');
    expect(seen).toEqual([{ id: 'all' }]);
    expect(pills(el).map((pill) => pill.querySelector('.text')?.textContent)).toEqual(
      QUEUES.map((option) => option.label),
    );
  });

  it('moves focus with the tab stop, which is what makes arrowing usable', async () => {
    const el = await mount({ selected: 'all' });
    await press(el, 0, 'ArrowRight');
    expect(el.shadowRoot?.activeElement).toBe(pills(el)[1]);
  });

  it('preserves focused filter identity when the host reorders options', async () => {
    const el = await mount({ selected: 'attention' });
    const focused = pills(el)[1];
    focused?.focus();

    el.options = [QUEUES[3]!, QUEUES[1]!, QUEUES[0]!, QUEUES[2]!];
    await el.updateComplete;

    expect(pills(el)[1]).toBe(focused);
    expect(el.shadowRoot?.activeElement).toBe(focused);
    expect(focused?.textContent).toContain('Needs a look');
  });

  it('uses native non-submit buttons inside a host form', async () => {
    const form = document.createElement('form');
    const el = document.createElement('aui-filter-bar') as FilterBar;
    Object.assign(el, { options: QUEUES, selected: 'all' });
    let submissions = 0;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submissions += 1;
    });
    form.append(el);
    document.body.append(form);
    await el.updateComplete;

    expect(pills(el).every((pill) => pill.type === 'button')).toBe(true);
    pills(el)[1]?.click();
    expect(submissions).toBe(0);
  });

  it('makes the complete bar natively disabled and blocks every request route', async () => {
    const el = await mount({ selected: 'all', disabled: true });
    const seen = selections(el);
    const root = el.shadowRoot?.querySelector('.root');

    expect(root?.getAttribute('aria-disabled')).toBe('true');
    expect(pills(el).every((pill) => pill.disabled)).toBe(true);
    expect(tabIndexes(el)).toEqual(['-1', '-1', '-1', '-1']);
    pills(el)[1]?.click();
    await press(el, 0, 'ArrowRight');
    expect(seen).toEqual([]);
    expect(el.selected).toBe('all');
  });

  it('fails closed on oversized, malformed, or duplicate direct-property options', async () => {
    const oversized = await mount({
      options: Array.from({ length: MAX_FILTER_OPTIONS + 1 }, (_, index) => ({
        id: `filter-${index}`,
        label: `Filter ${index}`,
      })),
    });
    expect(oversized.shadowRoot?.querySelector('.root')).toBeNull();
    expect(oversized.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');

    document.body.innerHTML = '';
    const malformed = await mount({ options: [{ id: 'broken', label: 'Broken', count: Infinity }] });
    expect(malformed.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');

    document.body.innerHTML = '';
    const duplicate = await mount({ options: [QUEUES[0]!, QUEUES[0]!] });
    expect(duplicate.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('fails closed before oversized caller text reaches the DOM', async () => {
    const label = 'l'.repeat(201);
    const el = await mount({ label });
    expect(el.shadowRoot?.querySelector('.root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(el.shadowRoot?.textContent).not.toContain(label);
  });

  it('swallows the arrow key so the list underneath does not scroll', async () => {
    const el = await mount({ selected: 'all' });
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    pills(el)[0]?.dispatchEvent(event);
    await el.updateComplete;
    expect(event.defaultPrevented).toBe(true);
  });

  it('leaves keys it does not own alone', async () => {
    const el = await mount({ selected: 'all' });
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    pills(el)[0]?.dispatchEvent(event);
    await el.updateComplete;
    expect(event.defaultPrevented).toBe(false);
    expect(el.selected).toBe('all');
  });

  it('renders the empty state, not an empty radiogroup, when there is nothing to filter by', async () => {
    // A `role="radiogroup"` owning no radios is a real ARIA violation and, on
    // screen, a row of nothing where a control belongs.
    const el = await mount({ options: [] });
    expect(el.shadowRoot?.querySelector('.root')).toBeNull();
    expect(el.shadowRoot?.querySelector('[role="radiogroup"]')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'blank' as FilterBar['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('shows the designed state instead of the filters when not ready', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.root')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('offline');
  });
});

describe('FilterBar entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(FilterBarEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(FilterBarEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits a name for', () => {
    expect([...FilterBarEntry.parts].sort()).toEqual(['count', 'option', 'root', 'state', 'state-action', 'state-glyph']);
  });

  it('ships a zero in its own example, so the case is exercised everywhere the preview is', () => {
    // The preview is what the a11y, keyboard and parts sweeps mount. A preview
    // whose counts were all positive would leave the zero case unswept by
    // every catalog-wide guard in the repository.
    const options = FilterBarEntry.preview?.props.options as FilterOption[];
    expect(options.some((option) => option.count === 0)).toBe(true);
  });

  it('bounds protocol collections, strings, counts, and emitted ids', () => {
    const shape = FilterBarEntry.props.shape;
    const option = { id: 'open', label: 'Open', count: 0 };
    const options = Array.from({ length: MAX_FILTER_OPTIONS }, (_, index) => ({
      ...option,
      id: `open-${index}`,
    }));
    expect(shape.options?.safeParse(options).success).toBe(true);
    expect(shape.options?.safeParse([...options, { ...option, id: 'overflow' }]).success).toBe(false);
    expect(shape.options?.safeParse([{ ...option, label: 'l'.repeat(201) }]).success).toBe(false);
    expect(shape.options?.safeParse([{ ...option, count: Infinity }]).success).toBe(false);
    expect(
      FilterBarEntry.events.FilterSelected?.detail.safeParse({ id: 'i'.repeat(201) }).success,
    ).toBe(false);
  });

  it('publishes disabled without adding icon or URL authority', () => {
    expect(FilterBarEntry.props.shape.disabled?.safeParse(true).success).toBe(true);
    expect(FilterBarEntry.elementProperties).toContainEqual({ name: 'disabled', kind: 'boolean' });
    expect(Object.keys(FilterBarEntry.props.shape)).not.toEqual(
      expect.arrayContaining(['icon', 'url', 'href']),
    );
  });

  it('picks a filter its own options actually carry', () => {
    const options = FilterBarEntry.preview?.props.options as FilterOption[];
    const selected = String(FilterBarEntry.preview?.props.selected ?? '');
    expect(options.map((option) => option.id)).toContain(selected);
  });
});

/**
 * The designed states carry SHAPE, not only words: a mark per state, read from
 * the DOM this component actually renders.
 */
describe('FilterBar designed-state shape', () => {
  it('draws a row of pills while loading, not a stack of text lines', async () => {
    const el = await mount({ state: 'loading' });
    const row = el.shadowRoot?.querySelector('.state-skeleton .sk-row');
    expect(row?.querySelectorAll('.sk-block').length).toBe(3);
    expect(row?.querySelectorAll('.sk-line').length).toBe(0);
    // The silhouette sits inside aria-hidden: a word in it is a word nobody hears.
    expect(el.shadowRoot?.querySelector('.state-skeleton')?.textContent?.trim()).toBe('');
  });

  it('shows the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state[data-kind="streaming"] .state-dots')).not.toBeNull();
  });

  it('marks offline stale and shows no filter that may already be wrong', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.state-stale')?.hasAttribute('hidden')).toBe(false);
    expect(pills(el).length).toBe(0);
  });
});
