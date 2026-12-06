import { describe, it, expect, beforeEach } from 'vitest';
import './radio-group.js';
import { RadioGroupEntry, type RadioGroup, type RadioOption } from './radio-group.js';

const OPTIONS: RadioOption[] = [
  { value: 'recent', label: 'Recent activity', description: 'The last two weeks of changes' },
  { value: 'quarter', label: 'This quarter' },
  { value: 'everything', label: 'The whole workspace', disabled: true },
];

async function mount(props: Partial<RadioGroup> = {}): Promise<RadioGroup> {
  const el = document.createElement('aui-radio-group') as RadioGroup;
  Object.assign(el, {
    name: 'briefing-depth',
    label: 'How much should the briefing cover?',
    options: OPTIONS,
    value: '',
    ...props,
  });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function radiosOf(el: RadioGroup): HTMLInputElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLInputElement>('.control') ?? [])];
}

function tabIndexes(el: RadioGroup): number[] {
  return radiosOf(el).map((radio) => Number(radio.getAttribute('tabindex')));
}

async function arrow(el: RadioGroup, from: number, key: string): Promise<void> {
  el.addEventListener(
    'aui-radio-changed',
    (event) => {
      el.value = (event as CustomEvent<{ value: string }>).detail.value;
    },
    { once: true },
  );
  radiosOf(el)[from]!.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }),
  );
  await el.updateComplete;
}

describe('RadioGroup element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('is one composite widget with an accessible name, not three loose controls', async () => {
    const el = await mount({ label: 'How much should the briefing cover?' });
    const group = el.shadowRoot?.querySelector('.root')!;
    expect(group.getAttribute('role')).toBe('radiogroup');
    expect(group.getAttribute('aria-label')).toBe('How much should the briefing cover?');
  });

  it('names every option for a screen reader', async () => {
    const el = await mount();
    expect(radiosOf(el).map((radio) => radio.getAttribute('aria-label'))).toEqual([
      'Recent activity',
      'This quarter',
      'The whole workspace',
    ]);
  });

  it('renders bounded visual samples without changing the spoken option names', async () => {
    const el = await mount({
      options: [
        { value: 'teal', label: 'Deep water', visual: { kind: 'swatch', colors: [
          { red: 13, green: 111, blue: 106 },
          { red: 250, green: 246, blue: 239 },
        ] } },
        { value: 'large', label: 'Large text', visual: { kind: 'text', text: 'Aa', scale: 'xl', font: 'humanist' } },
      ],
    });
    expect(radiosOf(el).map((radio) => radio.getAttribute('aria-label'))).toEqual(['Deep water', 'Large text']);
    const visuals = [...(el.shadowRoot?.querySelectorAll<HTMLElement>('[part=visual]') ?? [])];
    expect(visuals).toHaveLength(2);
    expect(visuals.every((sample) => sample.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(visuals[0]?.querySelectorAll('.swatch-color')).toHaveLength(2);
    expect(visuals[1]?.textContent?.trim()).toBe('Aa');
    expect(visuals[1]?.dataset.scale).toBe('xl');
    expect(visuals[1]?.dataset.font).toBe('humanist');
    expect(el.shadowRoot?.querySelectorAll('button, a, select, textarea')).toHaveLength(0);
  });

  it('rejects executable, unbounded and CSS-shaped visual samples', async () => {
    const invalid = [
      { kind: 'text', text: '<script>alert(1)</script>' },
      { kind: 'text', text: 'Aa', font: 'url(https://example.invalid/font)' },
      { kind: 'swatch', colors: [{ red: -1, green: 0, blue: 0 }] },
      { kind: 'swatch', colors: [
        { red: 13, green: 111, blue: 106 },
        { red: 250, green: 246, blue: 239 },
        { red: 0, green: 0, blue: 0 },
      ] },
    ];
    for (const visual of invalid) {
      const el = await mount({ options: [{ value: 'one', label: 'One', visual }] as RadioOption[] });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
      expect(radiosOf(el)).toHaveLength(0);
      el.remove();
    }
  });

  it('binds an option"s description to the control it describes', async () => {
    const el = await mount();
    const described = radiosOf(el)[0]!.getAttribute('aria-describedby')!;
    expect(el.shadowRoot?.querySelector(`#${described}`)?.textContent?.trim()).toBe(
      'The last two weeks of changes',
    );
    // Only where there is one: a dangling IDREF asserts a description the
    // reader never gets, which is strictly worse than none.
    expect(radiosOf(el)[1]?.hasAttribute('aria-describedby')).toBe(false);
  });

  it('binds every option to one form group', async () => {
    const el = await mount({ name: 'briefing-depth' });
    expect(radiosOf(el).map((radio) => radio.getAttribute('name'))).toEqual([
      'briefing-depth',
      'briefing-depth',
      'briefing-depth',
    ]);
  });

  // --- the roving tab stop -------------------------------------------------

  it('keeps EXACTLY ONE tab stop, so Tab enters the group rather than walking it', async () => {
    // Zero tab stops makes the whole group unreachable from the keyboard —
    // the real defect a roving index introduces. More than one is not roving
    // at all. `isRovingCompositeMember` in the keyboard guard permits a
    // negative tabindex only in the exactly-one shape.
    const el = await mount({ value: 'quarter' });
    expect(tabIndexes(el).filter((index) => index === 0)).toHaveLength(1);
    expect(tabIndexes(el)).toEqual([-1, 0, -1]);
  });

  it('puts the tab stop on the picked option, so Tab lands on the answer', async () => {
    const el = await mount({ value: 'recent' });
    expect(tabIndexes(el)).toEqual([0, -1, -1]);
  });

  it('puts the tab stop on the first pickable option before anything is picked', async () => {
    const el = await mount({ value: '' });
    expect(tabIndexes(el)).toEqual([0, -1, -1]);
  });

  it('never parks the tab stop on a disabled option — a disabled tab stop is no tab stop', async () => {
    const el = await mount({ value: 'everything' });
    expect(tabIndexes(el)).toEqual([0, -1, -1]);
  });

  it('marks an all-disabled group aria-disabled while the landed tab-stop anchor stays', async () => {
    // The tab-stop SHAPE is the landed contract (first option keeps the
    // marker — pinned by the all-disabled arrow-key test below). This
    // branch's surviving addition is the group-level aria-disabled signal.
    const el = await mount({
      options: OPTIONS.map((option) => ({ ...option, disabled: true })),
      value: '',
    });
    expect(tabIndexes(el)).toEqual([0, -1, -1]);
    expect(el.shadowRoot?.querySelector('[role="radiogroup"]')?.getAttribute('aria-disabled')).toBe(
      'true',
    );
  });

  it('moves the tab stop with the answer', async () => {
    const el = await mount({ value: 'recent' });
    el.value = 'quarter';
    await el.updateComplete;
    expect(tabIndexes(el)).toEqual([-1, 0, -1]);
  });

  // --- keyboard traversal --------------------------------------------------

  it('arrowing moves to the next option AND picks it, the way the platform does', async () => {
    const el = await mount({ value: 'recent' });
    const detail: unknown[] = [];
    el.addEventListener('aui-radio-changed', (event) =>
      detail.push((event as CustomEvent).detail),
    );

    await arrow(el, 0, 'ArrowDown');

    expect(el.value).toBe('quarter');
    expect(detail).toEqual([{ value: 'quarter' }]);
  });

  it('treats Right like Down and Left like Up, so the group works in either orientation', async () => {
    const right = await mount({ value: 'recent' });
    await arrow(right, 0, 'ArrowRight');
    expect(right.value).toBe('quarter');

    const left = await mount({ value: 'quarter' });
    await arrow(left, 1, 'ArrowLeft');
    expect(left.value).toBe('recent');
  });

  it('reverses horizontal arrow movement in an RTL horizontal group', async () => {
    const options = OPTIONS.map((option) => ({ ...option, disabled: false }));
    const el = await mount({ options, value: 'quarter', orientation: 'horizontal', dir: 'rtl' });

    await arrow(el, 1, 'ArrowRight');
    expect(el.value).toBe('recent');
    await arrow(el, 0, 'ArrowLeft');
    expect(el.value).toBe('quarter');
  });

  it('leaves an all-disabled group stable when an arrow key is dispatched', async () => {
    const el = await mount({
      options: OPTIONS.map((option) => ({ ...option, disabled: true })),
      value: '',
      orientation: 'horizontal',
      dir: 'rtl',
    });
    const detail: unknown[] = [];
    el.addEventListener('aui-radio-changed', (event) =>
      detail.push((event as CustomEvent).detail),
    );

    const event = new KeyboardEvent('keydown', {
      key: 'ArrowLeft',
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    radiosOf(el)[0]!.dispatchEvent(event);
    await el.updateComplete;

    expect(el.value).toBe('');
    expect(detail).toEqual([]);
    expect(tabIndexes(el)).toEqual([0, -1, -1]);
    expect(event.defaultPrevented).toBe(false);
  });

  it('skips a disabled option rather than landing on one', async () => {
    // Wrapping past the disabled third option lands back on the first, not on
    // an answer nobody can give.
    const el = await mount({ value: 'quarter' });
    await arrow(el, 1, 'ArrowDown');
    expect(el.value).toBe('recent');
  });

  it('wraps backwards past the disabled option too', async () => {
    const el = await mount({ value: 'recent' });
    await arrow(el, 0, 'ArrowUp');
    expect(el.value).toBe('quarter');
  });

  it('Home and End reach the first and last pickable options', async () => {
    const el = await mount({ value: 'quarter' });
    await arrow(el, 1, 'Home');
    expect(el.value).toBe('recent');

    // End stops at the last option that can be picked, not the last option.
    await arrow(el, 0, 'End');
    expect(el.value).toBe('quarter');
  });

  it('stops the arrow key from scrolling the surface underneath the group', async () => {
    const el = await mount({ value: 'recent' });
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowDown',
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    radiosOf(el)[0]!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it('leaves keys it does not own alone, so type-ahead and Tab still work', async () => {
    const el = await mount({ value: 'recent' });
    const event = new KeyboardEvent('keydown', {
      key: 'Tab',
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    radiosOf(el)[0]!.dispatchEvent(event);
    await el.updateComplete;
    expect(event.defaultPrevented).toBe(false);
    expect(el.value).toBe('recent');
  });

  // --- picking, state ------------------------------------------------------

  it('requests an answer and restores the native radios until the host accepts it', async () => {
    const el = await mount({ value: 'recent' });
    const detail: unknown[] = [];
    el.addEventListener('aui-radio-changed', (event) =>
      detail.push((event as CustomEvent).detail),
    );

    const radio = radiosOf(el)[1]!;
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;

    expect(el.value).toBe('recent');
    expect(detail).toEqual([{ value: 'quarter' }]);
    expect(radiosOf(el).map((radio) => radio.checked)).toEqual([true, false, false]);
  });

  it('reports the change beyond its own shadow root, where a host can hear it', async () => {
    const el = await mount();
    const heard: unknown[] = [];
    document.body.addEventListener('aui-radio-changed', (event) =>
      heard.push((event as CustomEvent).detail),
    );
    await arrow(el, 0, 'ArrowDown');
    expect(heard).toEqual([{ value: 'quarter' }]);
  });

  it('refuses to answer with a disabled option', async () => {
    const el = await mount({ value: 'recent' });
    const heard: unknown[] = [];
    el.addEventListener('aui-radio-changed', (event) => heard.push(event));

    radiosOf(el)[2]!.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await el.updateComplete;

    expect(el.value).toBe('recent');
    expect(heard).toEqual([]);
  });

  it('checks the picked option and only that one', async () => {
    const el = await mount({ value: 'quarter' });
    expect(radiosOf(el).map((radio) => radio.checked)).toEqual([false, true, false]);
  });

  it('carries the orientation for a screen reader as well as the stylesheet', async () => {
    const el = await mount({ orientation: 'horizontal' });
    expect(el.shadowRoot?.querySelector('.root')?.getAttribute('aria-orientation')).toBe(
      'horizontal',
    );
    expect(el.getAttribute('orientation')).toBe('horizontal');
  });

  it('shows the empty state rather than a radiogroup that owns no radios', async () => {
    // An ARIA composite with no members is both a real violation and a
    // question with no answers on screen.
    const el = await mount({ options: [] });
    expect(el.shadowRoot?.querySelector('[role="radiogroup"]')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
  });

  it('rejects unnamed, malformed, duplicate, and oversized groups', async () => {
    const cases: Partial<RadioGroup>[] = [
      { label: '' },
      { name: '' },
      { options: null as unknown as RadioOption[] },
      { options: [{ value: 'same', label: 'One' }, { value: 'same', label: 'Two' }] },
      {
        options: Array.from({ length: 101 }, (_, index) => ({
          value: `v-${index}`,
          label: `Option ${index}`,
        })),
      },
      { orientation: 'diagonal' as RadioGroup['orientation'] },
    ];
    for (const props of cases) {
      const el = await mount(props);
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
      expect(radiosOf(el)).toHaveLength(0);
      el.remove();
    }
  });

  it('keeps focus on the same option identity when options reorder', async () => {
    const options = OPTIONS.map((option) => ({ ...option, disabled: false }));
    const el = await mount({ options, value: 'quarter' });
    radiosOf(el)[1]?.focus();
    el.options = [options[1]!, options[0]!, options[2]!];
    await el.updateComplete;
    expect(el.shadowRoot?.activeElement).toBe(radiosOf(el)[0]);
    expect((el.shadowRoot?.activeElement as HTMLInputElement | null)?.value).toBe('quarter');
  });

  it('releases focus when the focused option becomes disabled', async () => {
    const options = OPTIONS.map((option) => ({ ...option, disabled: false }));
    const el = await mount({ options, value: 'recent' });
    radiosOf(el)[0]?.focus();
    el.options = options.map((option, index) => ({ ...option, disabled: index === 0 }));
    await el.updateComplete;
    expect(el.shadowRoot?.activeElement).toBeNull();
  });

  it('shows the designed state instead of the options when not ready', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.control')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('offline');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'choosing' as RadioGroup['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('RadioGroup entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(RadioGroupEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(RadioGroupEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits', () => {
    expect(RadioGroupEntry.parts).toEqual(['root', 'option', 'control', 'visual', 'label', 'state', 'state-glyph', 'state-action']);
  });

  it('reports an answer and never a decision', () => {
    expect(Object.keys(RadioGroupEntry.events)).toEqual(['SelectionChanged']);
    expect(Object.keys(RadioGroupEntry.events.SelectionChanged!.detail.shape)).toEqual(['value']);
  });

  it('keeps consent vocabulary out of its own default copy', () => {
    const words = (RadioGroupEntry.preview!.props.options as RadioOption[])
      .map((option) => `${option.label} ${option.description ?? ''}`)
      .join(' ')
      .toLowerCase();
    for (const phrase of ['approve', 'allow', 'confirm', 'authorise', 'consent', 'permit']) {
      expect(words).not.toContain(phrase);
    }
  });

  it('projects no children — a radio group draws its own options', () => {
    expect(RadioGroupEntry.acceptsChildren).toBe(false);
  });

  it('bounds and de-duplicates the public options schema', () => {
    const duplicate = OPTIONS.map((option) => ({ ...option, value: 'same' }));
    const oversized = Array.from({ length: 101 }, (_, index) => ({
      value: `v-${index}`,
      label: `Option ${index}`,
    }));
    expect(RadioGroupEntry.props.shape.options?.safeParse(duplicate).success).toBe(false);
    expect(RadioGroupEntry.props.shape.options?.safeParse(oversized).success).toBe(false);
    expect(RadioGroupEntry.props.shape.options?.safeParse([
      { value: 'one', label: 'One', visual: { kind: 'swatch', colors: [{ red: 13, green: 111, blue: 106 }] } },
      { value: 'two', label: 'Two', visual: { kind: 'text', text: 'Aa', scale: 'lg', font: 'serif' } },
    ]).success).toBe(true);
    expect(RadioGroupEntry.props.shape.options?.safeParse([
      { value: 'one', label: 'One', visual: { kind: 'text', text: 'Aa', style: 'font-size:999px' } },
    ]).success).toBe(false);
  });
});

/**
 * The designed states carry SHAPE, not only words: a mark per state, read from
 * the DOM this component actually renders.
 */
describe('RadioGroup designed-state shape', () => {
  it('draws three dot-and-label rows while loading', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-row').length).toBe(3);
    expect(skeleton?.querySelectorAll('.sk-circle').length).toBe(3);
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(3);
    // The silhouette sits inside aria-hidden: a word in it is a word nobody hears.
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the group as an unreachable spacer while loading, so the box is the group\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the real group stays in flow so a form does not reflow the
    // moment it starts loading, and is `inert` and `aria-hidden` because it
    // is last render's options, not this one's.
    const el = await mount({ state: 'loading' });
    const spacer = el.shadowRoot?.querySelector('[role="radiogroup"]')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
  });

  it('shows the live indicator while streaming, and keeps the group reachable but inert to a pick', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state[data-kind="streaming"] .state-dots')).not.toBeNull();
    const group = el.shadowRoot?.querySelector('[role="radiogroup"]');
    expect(group?.closest('.state-keep-content')?.hasAttribute('inert')).toBe(false);
    let seen = 0;
    el.addEventListener('aui-radio-changed', () => (seen += 1));
    el.shadowRoot?.querySelector<HTMLInputElement>('.control')?.click();
    expect(seen).toBe(0);
  });

  it('marks offline stale and shows no answer that may already be wrong', async () => {
    const el = await mount({ state: 'offline', value: OPTIONS[0]!.value });
    expect(el.shadowRoot?.querySelector('.state-stale')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('[role="radiogroup"]')).toBeNull();
  });
});
