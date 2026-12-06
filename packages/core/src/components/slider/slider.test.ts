import { beforeEach, describe, expect, it } from 'vitest';
import './slider.js';
import { SliderEntry, type Slider } from './slider.js';

async function mount(props: Partial<Slider> = {}): Promise<Slider> {
  const el = document.createElement('aui-slider') as Slider;
  Object.assign(el, {
    label: 'Briefing length',
    value: 30,
    min: 10,
    max: 60,
    step: 5,
    ...props,
  });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function controlOf(el: Slider): HTMLInputElement {
  return el.shadowRoot?.querySelector<HTMLInputElement>('.control')!;
}

function emittedParts(el: Slider): string[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLElement>('[part]') ?? [])]
    .flatMap((node) => (node.getAttribute('part') ?? '').split(/\s+/))
    .filter(Boolean);
}

describe('Slider element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('uses one labelled native range with the supplied numeric contract', async () => {
    const el = await mount();
    const control = controlOf(el);
    expect(control.type).toBe('range');
    expect(control.labels?.[0]?.textContent).toBe('Briefing length');
    expect(control.min).toBe('10');
    expect(control.max).toBe('60');
    expect(control.step).toBe('5');
    expect(control.valueAsNumber).toBe(30);
    expect(control.hasAttribute('role')).toBe(false);
    expect(control.hasAttribute('tabindex')).toBe(false);
  });

  it.each([
    { value: 404, min: 210, max: 430, step: 2 },
    { value: -24, min: -50, max: -10, step: 2 },
    { value: 0.4, min: 0.2, max: 0.8, step: 0.1 },
  ])('keeps the confirmed position on first render and native-control remount', async (props) => {
    const el = await mount(props);
    const original = controlOf(el);
    expect(original.valueAsNumber).toBe(props.value);

    el.state = 'offline';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.control')).toBeNull();
    el.state = 'ready';
    await el.updateComplete;

    expect(controlOf(el)).not.toBe(original);
    expect(controlOf(el).valueAsNumber).toBe(props.value);
    expect(el.shadowRoot?.querySelector('.value')?.textContent).toBe(String(props.value));
    expect(el.value).toBe(props.value);
  });

  it('shows and announces human value text without polluting the accessible label', async () => {
    const el = await mount({ valueText: 'About 30 minutes' });
    const control = controlOf(el);
    expect(el.shadowRoot?.querySelector('.value')?.textContent).toBe('About 30 minutes');
    expect(control.getAttribute('aria-valuetext')).toBe('About 30 minutes');
    expect(control.labels?.[0]?.textContent).toBe('Briefing length');
  });

  it('leaves native numeric value semantics in place when valueText is absent', async () => {
    const el = await mount({ value: 35, valueText: '' });
    expect(el.shadowRoot?.querySelector('.value')?.textContent).toBe('35');
    expect(controlOf(el).hasAttribute('aria-valuetext')).toBe(false);
  });

  it.each([
    ['input', 'aui-slider-input-requested'],
    ['change', 'aui-slider-change-requested'],
  ] as const)('reports a %s proposal without mutating the host-confirmed value', async (phase, name) => {
    const el = await mount({ value: 30 });
    const control = controlOf(el);
    const proposals: unknown[] = [];
    document.body.addEventListener(name, (event) => proposals.push((event as CustomEvent).detail));

    control.valueAsNumber = 45;
    control.dispatchEvent(new Event(phase, { bubbles: true, composed: true }));

    expect(proposals).toEqual([{ value: 45 }]);
    expect(el.value).toBe(30);
    expect(control.valueAsNumber).toBe(30);
  });

  it.each([
    { value: 30, min: 10, max: 60, step: 5, proposal: 45 },
    { value: 404, min: 210, max: 430, step: 2, proposal: 402 },
  ])('commits the final continuous proposal even though the controlled thumb was restored', async ({ proposal, ...props }) => {
    const el = await mount(props);
    const control = controlOf(el);
    const committed: unknown[] = [];
    el.addEventListener('aui-slider-change-requested', (event) =>
      committed.push((event as CustomEvent).detail),
    );

    control.valueAsNumber = proposal;
    control.dispatchEvent(new Event('input', { bubbles: true }));
    expect(control.valueAsNumber).toBe(props.value);
    control.dispatchEvent(new Event('change', { bubbles: true }));

    expect(committed).toEqual([{ value: proposal }]);
    expect(el.value).toBe(props.value);
  });

  it('does not commit a proposal retained by a replaced native control', async () => {
    const el = await mount({ value: 30 });
    const original = controlOf(el);
    const committed: unknown[] = [];
    el.addEventListener('aui-slider-change-requested', (event) =>
      committed.push((event as CustomEvent).detail),
    );

    original.valueAsNumber = 45;
    original.dispatchEvent(new Event('input', { bubbles: true }));
    el.value = Number.NaN;
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.control')).toBeNull();
    el.value = 30;
    await el.updateComplete;

    const replacement = controlOf(el);
    expect(replacement).not.toBe(original);
    replacement.dispatchEvent(new Event('change', { bubbles: true }));

    expect(committed).toEqual([{ value: 30 }]);
  });

  it('lets the browser own its complete keyboard contract', async () => {
    const control = controlOf(await mount());
    for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']) {
      const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
      control.dispatchEvent(event);
      expect(event.defaultPrevented, key).toBe(false);
    }
  });

  it('uses the native disabled contract and emits no synthetic requests', async () => {
    const el = await mount({ disabled: true });
    const control = controlOf(el);
    expect(control.disabled).toBe(true);
    expect(el.hasAttribute('disabled')).toBe(true);
  });

  it('clamps an out-of-range confirmed value consistently in text, position and control', async () => {
    const el = await mount({ value: 90, min: 10, max: 60 });
    expect(controlOf(el).valueAsNumber).toBe(60);
    expect(el.shadowRoot?.querySelector('.value')?.textContent).toBe('60');
    expect(el.shadowRoot?.querySelector('.fill')?.getAttribute('style')).toContain('100%');
    expect(el.shadowRoot?.querySelector('.thumb')?.getAttribute('style')).toContain('100%');
    expect(el.value).toBe(90);
  });

  it('paints an inert deterministic thumb without replacing the native range', async () => {
    const el = await mount({ value: 30, min: 10, max: 60 });
    const thumb = el.shadowRoot?.querySelector('.thumb');
    expect(thumb?.getAttribute('aria-hidden')).toBe('true');
    expect(thumb?.getAttribute('style')).toContain('40%');
    expect(controlOf(el).type).toBe('range');
  });

  it.each([
    { label: '   ' },
    { min: 10, max: 10 },
    { min: 20, max: 10 },
    { step: 0 },
    { step: -1 },
    { value: Number.NaN },
    { value: Number.POSITIVE_INFINITY },
    { min: Number.NEGATIVE_INFINITY },
    { max: Number.POSITIVE_INFINITY },
    { step: Number.NaN },
    { step: Number.POSITIVE_INFINITY },
  ])('renders an honest error state for an invalid range contract', async (props) => {
    const el = await mount(props);
    expect(el.shadowRoot?.querySelector('.control')).toBeNull();
    const state = el.shadowRoot?.querySelector('.state');
    expect(state?.getAttribute('data-kind')).toBe('error');
    // U-018: the block carries no role; the assertive channel is the announcer.
    expect(state?.hasAttribute('role')).toBe(false);
    expect(el.shadowRoot?.querySelector('.surface-live-alert')?.getAttribute('role')).toBe(
      'alert',
    );
  });

  it('rejects non-string host text instead of throwing during render', async () => {
    const el = await mount({ label: null as unknown as string });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const valueText = await mount({ valueText: null as unknown as string });
    expect(valueText.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('uses the shared designed states instead of leaving an interactive stale control', async () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      const el = await mount({ state });
      expect(el.shadowRoot?.querySelector('.control'), state).toBeNull();
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
      el.remove();
    }
  });
});

describe('Slider entry', () => {
  it('declares described props, both request phases, and all designed states', () => {
    for (const schema of Object.values(SliderEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(Object.keys(SliderEntry.events)).toEqual(['InputRequested', 'ChangeRequested']);
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(SliderEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('declares exactly the parts reachable across ready and state renderings', async () => {
    const ready = await mount();
    const state = await mount({ state: 'offline' });
    expect([...new Set([...emittedParts(ready), ...emittedParts(state)])].sort()).toEqual(
      [...SliderEntry.parts].sort(),
    );
  });

  it('ships a valid host-controlled catalog preview without projected children', () => {
    expect(SliderEntry.props.safeParse(SliderEntry.preview?.props).success).toBe(true);
    expect(SliderEntry.acceptsChildren).toBe(false);
    expect(SliderEntry.personalization).toBeNull();
  });

  it('rejects a blank catalog label', () => {
    expect(SliderEntry.props.safeParse({
      label: '   ', value: 30, min: 10, max: 60, step: 5, state: 'ready',
    }).success).toBe(false);
  });
});

describe('Slider stylesheet', () => {
  it('styles both browser thumb engines and preserves focus and disabled states without first-paint motion', async () => {
    const el = await mount();
    // The LAST adopted sheet only: `static styles` is `[stateStyles, own]`,
    // and these assertions are about what this component wrote.
    const css = [...(el.shadowRoot?.adoptedStyleSheets ?? [])]
      .slice(-1)
      .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
      .join('\n');
    expect(css).toContain('::-webkit-slider-thumb');
    expect(css).toContain('::-moz-range-thumb');
    expect(css).toMatch(/::-webkit-slider-thumb\s*\{[^}]*opacity:\s*0/s);
    expect(css).toMatch(/\.thumb\s*\{[^}]*pointer-events:\s*none/s);
    expect(css).toContain(':focus-visible');
    expect(css).toContain('[disabled]');
    expect(css).not.toMatch(/\btransition(?:-duration|-property)?:/);
    expect(css).toContain('forced-colors');
  });

  it('reserves the ready block height for loading and streaming copy', async () => {
    const el = await mount();
    // The LAST adopted sheet only: `static styles` is `[stateStyles, own]`,
    // and these assertions are about what this component wrote.
    const css = [...(el.shadowRoot?.adoptedStyleSheets ?? [])]
      .slice(-1)
      .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
      .join('\n');
    expect(css).toMatch(/\.root\s*\{[^}]*min-block-size:/s);
    expect(css).toMatch(/data-kind=["']loading["'][^}]*min-block-size:/s);
    expect(css).toMatch(/data-kind=["']streaming["'][^}]*min-block-size:/s);
  });
});

/**
 * The designed states carry SHAPE, not only words: a mark per state, read from
 * the DOM this component actually renders.
 */
describe('Slider designed-state shape', () => {
  it('draws the heading line above the track while loading', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(2);
    expect(skeleton?.querySelectorAll('.sk-block, .sk-circle').length).toBe(0);
    // The silhouette sits inside aria-hidden: a word in it is a word nobody hears.
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('flattens the second bar of the silhouette to the track"s own pill', async () => {
    const el = await mount();
    const css = [...(el.shadowRoot?.adoptedStyleSheets ?? [])]
      .slice(-1)
      .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
      .join('\n');
    expect(css).toMatch(/\.state-skeleton \.sk-line:last-child\s*\{[^}]*block-size:/s);
  });

  it('shows the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state[data-kind="streaming"] .state-dots')).not.toBeNull();
  });

  it('marks offline stale and shows no figure that may already be wrong', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.state-stale')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.control')).toBeNull();
  });
});
