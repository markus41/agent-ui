import { describe, it, expect, beforeEach } from 'vitest';
import './choice-row.js';
import { ChoiceRowEntry, type ChoiceOption, type ChoiceRow } from './choice-row.js';

const OPTIONS: ChoiceOption[] = [
  { value: 'revenue', label: 'Revenue growth' },
  { value: 'operations', label: 'Operational execution', description: 'Delivery and blockers' },
  { value: 'customers', label: 'Customer outcomes' },
];

async function mount(props: Partial<ChoiceRow> = {}): Promise<ChoiceRow> {
  const el = document.createElement('aui-choice-row') as ChoiceRow;
  Object.assign(el, { options: OPTIONS, label: 'What should it lead with?', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function chips(el: ChoiceRow): HTMLButtonElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.chip') ?? [])];
}

function tabStops(el: ChoiceRow): HTMLButtonElement[] {
  return chips(el).filter((chip) => chip.getAttribute('tabindex') === '0');
}

describe('ChoiceRow element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders one chip per option, with its label and description', async () => {
    const el = await mount();
    expect(chips(el)).toHaveLength(3);
    expect(chips(el)[1]?.textContent).toContain('Operational execution');
    expect(chips(el)[1]?.textContent).toContain('Delivery and blockers');
  });

  it('is a radiogroup of radios when single-answer', async () => {
    const el = await mount({ value: 'operations' });
    expect(el.shadowRoot?.querySelector('.chips')?.getAttribute('role')).toBe('radiogroup');
    expect(chips(el).map((chip) => chip.getAttribute('role'))).toEqual(['radio', 'radio', 'radio']);
    expect(chips(el).map((chip) => chip.getAttribute('aria-checked'))).toEqual([
      'false',
      'true',
      'false',
    ]);
  });

  it('is a group of checkboxes when multiple', async () => {
    const el = await mount({ multiple: true, value: ['revenue', 'customers'] });
    expect(el.shadowRoot?.querySelector('.chips')?.getAttribute('role')).toBe('group');
    expect(chips(el).map((chip) => chip.getAttribute('role'))).toEqual([
      'checkbox',
      'checkbox',
      'checkbox',
    ]);
    expect(chips(el).map((chip) => chip.getAttribute('aria-checked'))).toEqual([
      'true',
      'false',
      'true',
    ]);
  });

  it('names the group from the label so a screen reader reads the question', async () => {
    const el = await mount();
    const group = el.shadowRoot?.querySelector('.chips');
    expect(group?.getAttribute('aria-labelledby')).toBe('choice-label');
    expect(el.shadowRoot?.querySelector('#choice-label')?.textContent?.trim()).toBe(
      'What should it lead with?',
    );
  });

  it('shows the error state instead of an unnamed group', async () => {
    const el = await mount({ label: '' });
    expect(el.shadowRoot?.querySelector('[role="radiogroup"]')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('requests the answer without mutating the host-controlled value', async () => {
    const el = await mount();
    const detail: unknown[] = [];
    el.addEventListener('aui-choice-change', (event) => detail.push((event as CustomEvent).detail));
    chips(el)[2]?.click();
    await el.updateComplete;
    expect(detail).toEqual([{ value: 'customers', values: ['customers'] }]);
    expect(el.value).toBe('');
    expect(chips(el).map((chip) => chip.getAttribute('aria-checked'))).toEqual([
      'false',
      'false',
      'false',
    ]);
  });

  it('renders a single-answer request after the host accepts it', async () => {
    const el = await mount({ value: 'revenue' });
    el.addEventListener('aui-choice-change', (event) => {
      el.value = (event as CustomEvent<{ value: string }>).detail.value;
    });
    chips(el)[1]?.click();
    await el.updateComplete;
    expect(el.value).toBe('operations');
    expect(chips(el).map((chip) => chip.getAttribute('aria-checked'))).toEqual([
      'false',
      'true',
      'false',
    ]);
  });

  it('adds and removes from the selection on a multiple row', async () => {
    // Multi-select is invisible to the manifest-driven variant sweeps —
    // `propVariants` varies enum props, and `multiple` is a boolean — so this
    // is the only place its markup and its event detail are proven.
    const el = await mount({ multiple: true, value: ['revenue'] });
    const detail: { value: string; values: string[] }[] = [];
    el.addEventListener('aui-choice-change', (event) =>
      {
        const next = (event as CustomEvent<{ value: string; values: string[] }>).detail;
        detail.push(next);
        el.value = next.values;
      },
    );

    chips(el)[2]?.click();
    await el.updateComplete;
    expect(detail.at(-1)).toEqual({ value: 'customers', values: ['revenue', 'customers'] });

    chips(el)[0]?.click();
    await el.updateComplete;
    expect(detail.at(-1)).toEqual({ value: 'revenue', values: ['customers'] });
    expect(chips(el).map((chip) => chip.getAttribute('aria-checked'))).toEqual([
      'false',
      'false',
      'true',
    ]);
  });

  it('makes every native choice control inaccessible to activation while disabled', async () => {
    const el = await mount({ value: 'operations', disabled: true });
    const group = el.shadowRoot?.querySelector('.chips');

    expect(el.hasAttribute('disabled')).toBe(true);
    expect(group?.getAttribute('aria-disabled')).toBe('true');
    expect(chips(el).every((chip) => chip.disabled)).toBe(true);
    expect(chips(el).every((chip) => chip.getAttribute('tabindex') === '-1')).toBe(true);
    expect(chips(el)[1]?.getAttribute('aria-checked')).toBe('true');
  });

  it('does not change or emit through native or synthetic activation while disabled', async () => {
    const el = await mount({ value: 'operations', disabled: true });
    const detail: unknown[] = [];
    el.addEventListener('aui-choice-change', (event) => detail.push((event as CustomEvent).detail));

    // `.click()` covers the native path; dispatchEvent covers hosts that send a
    // synthetic event directly, which disabled HTML controls do not suppress.
    chips(el)[2]?.click();
    chips(el)[2]?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    chips(el)[1]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    chips(el)[2]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await el.updateComplete;

    expect(detail).toEqual([]);
    expect(el.value).toBe('operations');
    expect(chips(el).map((chip) => chip.getAttribute('aria-checked'))).toEqual([
      'false',
      'true',
      'false',
    ]);
  });

  it('keeps exactly one tab stop on a single-answer row — the selected chip', async () => {
    const el = await mount({ value: 'customers' });
    expect(tabStops(el)).toHaveLength(1);
    expect(tabStops(el)[0]?.textContent).toContain('Customer outcomes');
  });

  it('keeps a tab stop on the first chip when nothing is selected yet', async () => {
    // Without this the whole group is unreachable by Tab — the failure mode a
    // roving tab index introduces if it assumes a selection already exists.
    const el = await mount({ value: '' });
    expect(tabStops(el)).toHaveLength(1);
    expect(tabStops(el)[0]).toBe(chips(el)[0]);
  });

  it('gives every chip its own tab stop on a multiple row, as checkboxes have', async () => {
    const el = await mount({ multiple: true, value: [] });
    expect(tabStops(el)).toHaveLength(3);
  });

  it('does not claim arrow keys for a multiple row of independent checkboxes', async () => {
    const el = await mount({ multiple: true, value: [] });
    chips(el)[0]?.focus();
    const event = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      bubbles: true,
      cancelable: true,
    });
    chips(el)[0]?.dispatchEvent(event);
    await el.updateComplete;
    expect(event.defaultPrevented).toBe(false);
    expect(el.shadowRoot?.activeElement).toBe(chips(el)[0]);
  });

  it('moves the tab stop with the arrow keys and wraps at both ends', async () => {
    const el = await mount({ value: '' });
    chips(el)[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    expect(tabStops(el)[0]).toBe(chips(el)[1]);

    chips(el)[1]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await el.updateComplete;
    chips(el)[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await el.updateComplete;
    expect(tabStops(el)[0]).toBe(chips(el)[2]);
  });

  it('reverses horizontal arrow movement in RTL while leaving DOM order unchanged', async () => {
    const el = await mount({ value: '', dir: 'rtl' });

    chips(el)[1]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    expect(tabStops(el)[0]).toBe(chips(el)[0]);

    chips(el)[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await el.updateComplete;
    expect(tabStops(el)[0]).toBe(chips(el)[1]);
  });

  it('does not answer the question just because the focus moved', async () => {
    // A native radio group checks on arrow. Here every move would be a visible
    // answer sent to the host, so arrowing past three options must send none.
    const el = await mount({ value: '' });
    const detail: unknown[] = [];
    el.addEventListener('aui-choice-change', (event) => detail.push((event as CustomEvent).detail));
    chips(el)[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    chips(el)[1]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await el.updateComplete;
    expect(detail).toEqual([]);
    expect(el.value).toBe('');
  });

  it('hides the chips and announces the designed state when not ready', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.chips')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.state-title')?.textContent?.trim()).not.toBe('');
  });

  it('shows the empty state instead of an empty composite', async () => {
    const el = await mount({ options: [] });
    expect(el.shadowRoot?.querySelector('[role="radiogroup"]')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
  });

  it('rejects malformed, duplicate, and oversized option collections', async () => {
    const cases: unknown[] = [
      null,
      [{ value: 'same', label: 'One' }, { value: 'same', label: 'Two' }],
      Array.from({ length: 101 }, (_, index) => ({ value: `v-${index}`, label: `Choice ${index}` })),
      [{ value: 'ok', label: '' }],
    ];
    for (const options of cases) {
      const el = await mount({ options: options as ChoiceOption[] });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
      expect(chips(el)).toHaveLength(0);
      el.remove();
    }
  });

  it('keeps focus on the same choice identity when options reorder', async () => {
    const el = await mount({ value: '' });
    chips(el)[1]?.focus();
    el.options = [OPTIONS[1]!, OPTIONS[0]!, OPTIONS[2]!];
    await el.updateComplete;
    expect(el.shadowRoot?.activeElement).toBe(chips(el)[0]);
    expect(el.shadowRoot?.activeElement?.textContent).toContain('Operational execution');
  });

  it('releases focus when the row becomes disabled', async () => {
    const el = await mount();
    chips(el)[0]?.focus();
    el.disabled = true;
    await el.updateComplete;
    expect(el.shadowRoot?.activeElement).toBeNull();
  });

  it('reserves the known ready content during arrival states without exposing its controls', async () => {
    const el = await mount({ value: 'operations' });
    const selected = () => chips(el).map((chip) => chip.getAttribute('aria-checked'));

    expect(selected()).toEqual(['false', 'true', 'false']);

    for (const state of ['loading', 'streaming'] as const) {
      el.state = state;
      await el.updateComplete;

      const detail: unknown[] = [];
      el.addEventListener('aui-choice-change', (event) =>
        detail.push((event as CustomEvent).detail),
      );

      expect(el.shadowRoot?.querySelector('.root')?.hasAttribute('data-arriving')).toBe(true);
      expect(el.shadowRoot?.querySelector('.label')?.hasAttribute('hidden')).toBe(false);
      expect(el.shadowRoot?.querySelector('.chips')?.hasAttribute('hidden')).toBe(false);
      expect(el.shadowRoot?.querySelector('.chips')?.getAttribute('aria-disabled')).toBe('true');
      expect(chips(el).every((chip) => chip.disabled)).toBe(true);
      expect(chips(el).every((chip) => chip.tabIndex === -1)).toBe(true);
      expect(selected()).toEqual(['false', 'true', 'false']);
      chips(el)[2]?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
      expect(detail).toEqual([]);
      expect(el.value).toBe('operations');
    }

    el.state = 'ready';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.root')?.hasAttribute('data-arriving')).toBe(false);
    expect(chips(el).some((chip) => chip.disabled)).toBe(false);
    expect(selected()).toEqual(['false', 'true', 'false']);
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'Ready' as ChoiceRow['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('ChoiceRow entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(ChoiceRowEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(ChoiceRowEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('projects no children — a chip row is its own content', () => {
    expect(ChoiceRowEntry.acceptsChildren).toBe(false);
  });

  it('publishes disabled through the catalog and generated-adapter property contract', () => {
    expect(ChoiceRowEntry.props.shape.disabled?.safeParse(true).success).toBe(true);
    expect(ChoiceRowEntry.props.shape.disabled?.description).toContain('inert');
    expect(ChoiceRowEntry.elementProperties).toContainEqual({ name: 'disabled', kind: 'boolean' });
    expect(ChoiceRowEntry.preview?.props.disabled).toBe(false);
  });

  it('bounds and de-duplicates the public options schema', () => {
    const duplicate = OPTIONS.map((option) => ({ ...option, value: 'same' }));
    const oversized = Array.from({ length: 101 }, (_, index) => ({
      value: `v-${index}`,
      label: `Choice ${index}`,
    }));
    expect(ChoiceRowEntry.props.shape.options?.safeParse(duplicate).success).toBe(false);
    expect(ChoiceRowEntry.props.shape.options?.safeParse(oversized).success).toBe(false);
  });

  it('emits an answer, never a decision — the consent boundary this component sits behind', () => {
    // Answer capture may own its controls; consent may not. See the class
    // comment and this repo's issue #18: an approve/decline pair belongs in
    // ActionCard, projected from the host's light DOM.
    expect(Object.keys(ChoiceRowEntry.events)).toEqual(['ChoiceChange']);
    const detail = Object.keys(ChoiceRowEntry.events.ChoiceChange!.detail.shape);
    expect(detail).toEqual(['value', 'values']);
  });
});

describe('ChoiceRow stylesheet', () => {
  it('overlays arrival copy while the ready content continues to own block geometry', async () => {
    const el = await mount();
    const css = [...(el.shadowRoot?.adoptedStyleSheets ?? [])]
      .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
      .join('\n');

    expect(css).toMatch(/\.root\[data-arriving\][^{]*\{[^}]*position:\s*relative/s);
    expect(css).toMatch(/data-arriving[^}]*visibility:\s*hidden/s);
    expect(css).toMatch(/data-arriving[^}]*\.state[^}]*position:\s*absolute/s);
    expect(css).toMatch(/data-arriving[^}]*\.state[^}]*inset:\s*0/s);
  });
});

/**
 * The designed states carry SHAPE, not only words. The row"s own geometry is
 * reserved while loading and streaming and the block is painted over it, so
 * the silhouette is a single mark rather than a second copy of a layout that
 * is already in flow underneath.
 */
describe('ChoiceRow designed-state shape', () => {
  it('draws one bar over the reserved row while loading', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(1);
    expect(skeleton?.querySelectorAll('.sk-block, .sk-circle').length).toBe(0);
    // The silhouette sits inside aria-hidden: a word in it is a word nobody hears.
    expect(skeleton?.textContent?.trim()).toBe('');
    expect(el.shadowRoot?.querySelector('.root')?.hasAttribute('data-arriving')).toBe(true);
  });

  it('shows the live indicator while streaming, over the chips it already has', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state[data-kind="streaming"] .state-dots')).not.toBeNull();
    expect(chips(el).length).toBe(OPTIONS.length);
  });

  it('marks offline stale and shows no choice that may already be wrong', async () => {
    const el = await mount({ state: 'offline', value: OPTIONS[0]!.value });
    expect(el.shadowRoot?.querySelector('.state-stale')?.hasAttribute('hidden')).toBe(false);
    expect(chips(el).length).toBe(0);
  });
});
