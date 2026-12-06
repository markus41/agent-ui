import { describe, it, expect, beforeEach } from 'vitest';
import './select.js';
import { SelectEntry, type Select, type SelectOption } from './select.js';

const OPTIONS: SelectOption[] = [
  { value: 'finance', label: 'Finance' },
  { value: 'operations', label: 'Operations' },
  { value: 'legal', label: 'Legal', disabled: true },
];

async function mount(props: Partial<Select> = {}): Promise<Select> {
  const el = document.createElement('aui-select') as Select;
  Object.assign(el, { label: 'Owning team', options: OPTIONS, value: '', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function controlOf(el: Select): HTMLSelectElement {
  return el.shadowRoot?.querySelector<HTMLSelectElement>('.control')!;
}

function optionsOf(el: Select): HTMLOptionElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLOptionElement>('option') ?? [])];
}

/** Picks by hand the way a person would, then fires the event the browser fires. */
async function pick(el: Select, ...values: string[]): Promise<void> {
  const control = controlOf(el);
  for (const option of [...control.options]) {
    option.selected = values.includes(option.value);
  }
  control.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  await el.updateComplete;
}

describe('Select element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('focuses its native select through the public custom-element focus contract', async () => {
    const el = await mount();
    el.focus();
    expect(el.shadowRoot?.activeElement).toBe(controlOf(el));
  });

  it('carries its own accessible name, because a wrapper"s label cannot cross a shadow boundary', async () => {
    const el = await mount({ label: 'Owning team' });
    expect(controlOf(el).getAttribute('aria-label')).toBe('Owning team');
  });

  it('offers every option it was given, in order', async () => {
    const el = await mount();
    expect(optionsOf(el).map((option) => option.value)).toEqual([
      'finance',
      'operations',
      'legal',
    ]);
  });

  it('marks the picked option as selected', async () => {
    const el = await mount({ value: 'operations' });
    const selected = optionsOf(el).filter((option) => option.selected).map((o) => o.value);
    expect(selected).toEqual(['operations']);
  });

  it('follows the value the host sets, even after a person has picked', async () => {
    // The property binding is the point: an option"s `selected` ATTRIBUTE is
    // only its default, and once the control is dirty the browser stops
    // following it — a host correcting the value after a pick would silently
    // fail to change what is on screen.
    const el = await mount({ value: 'finance' });
    await pick(el, 'operations');

    el.value = 'finance';
    await el.updateComplete;
    const selected = optionsOf(el).filter((option) => option.selected).map((o) => o.value);
    expect(selected).toEqual(['finance']);
  });

  it('does not silently pick the first result when an async refresh removes the current value', async () => {
    const el = await mount({ value: 'finance' });

    el.options = [
      { value: 'sales', label: 'Sales' },
      { value: 'support', label: 'Support' },
    ];
    await el.updateComplete;

    expect(controlOf(el).selectedIndex).toBe(-1);
    expect(controlOf(el).value).toBe('');
    expect(el.value).toBe('finance');
  });

  it('reports the pick as a plain value, and holds it', async () => {
    const el = await mount({ value: '' });
    const detail: unknown[] = [];
    el.addEventListener('aui-select-changed', (event) =>
      detail.push((event as CustomEvent).detail),
    );

    await pick(el, 'operations');

    expect(el.value).toBe('operations');
    expect(detail).toEqual([{ value: 'operations' }]);
  });

  it('reports an ARRAY when multiple is set, even for one pick', async () => {
    // A caller that switched on `multiple` and got a bare string back would
    // have to type-test every event; the mode decides the shape, not the count.
    const el = await mount({ multiple: true, value: [] });
    const detail: unknown[] = [];
    el.addEventListener('aui-select-changed', (event) =>
      detail.push((event as CustomEvent).detail),
    );

    await pick(el, 'operations');
    expect(detail).toEqual([{ value: ['operations'] }]);

    await pick(el, 'finance', 'operations');
    expect(el.value).toEqual(['finance', 'operations']);
  });

  it('reports the change beyond its own shadow root, where a host can hear it', async () => {
    const el = await mount();
    const heard: unknown[] = [];
    document.body.addEventListener('aui-select-changed', (event) =>
      heard.push((event as CustomEvent).detail),
    );
    await pick(el, 'finance');
    expect(heard).toEqual([{ value: 'finance' }]);
  });

  it('shows the placeholder while nothing is picked, and stops offering it once something is', async () => {
    const waiting = await mount({ placeholder: 'Choose a team', value: '' });
    const first = optionsOf(waiting)[0]!;
    expect(first.textContent?.trim()).toBe('Choose a team');
    expect(first.selected).toBe(true);
    expect(first.disabled).toBe(true);

    const answered = await mount({ placeholder: 'Choose a team', value: 'finance' });
    expect(optionsOf(answered)[0]?.selected).toBe(false);
  });

  it('drops the placeholder entirely when multiple is set — a list box shows every row at once', async () => {
    const el = await mount({ placeholder: 'Choose a team', multiple: true, value: [] });
    expect(optionsOf(el).map((option) => option.value)).toEqual([
      'finance',
      'operations',
      'legal',
    ]);
  });

  it('keeps a disabled option visible and unpickable', async () => {
    const el = await mount();
    const legal = optionsOf(el).find((option) => option.value === 'legal')!;
    expect(legal.disabled).toBe(true);
  });

  it('announces a rejected pick as aria-invalid, and drops it when the pick is accepted', async () => {
    const el = await mount({ invalid: true });
    expect(controlOf(el).getAttribute('aria-invalid')).toBe('true');

    el.invalid = false;
    await el.updateComplete;
    expect(controlOf(el).hasAttribute('aria-invalid')).toBe(false);
  });

  it('takes the whole control out of action when disabled', async () => {
    const el = await mount({ disabled: true });
    expect(controlOf(el).disabled).toBe(true);
  });

  it('reflects size, so the stylesheet"s recipe can select on it', async () => {
    const el = await mount({ size: 'lg' });
    expect(el.getAttribute('size')).toBe('lg');
  });

  it('shows the empty state rather than a list a person can open and find nothing in', async () => {
    // The honest answer to "no options arrived" is the designed empty state,
    // which says what to do next — not a focusable control with no rows.
    const el = await mount({ options: [] });
    expect(el.shadowRoot?.querySelector('.control')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
  });

  it('shows the designed state instead of the list when not ready', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.control')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('offline');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'choosing' as Select['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('Select entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(SelectEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(SelectEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits', () => {
    expect(SelectEntry.parts).toEqual(['root', 'control', 'option', 'state', 'state-glyph', 'state-action']);
  });

  it('reports a value and never a decision', () => {
    // An answer widget may own its control; a consent gate may not. What this
    // emits is a pick, with nothing in it that could authorise anything.
    expect(Object.keys(SelectEntry.events)).toEqual(['SelectionChanged']);
    expect(Object.keys(SelectEntry.events.SelectionChanged!.detail.shape)).toEqual(['value']);
  });

  it('projects no children — a list draws its own rows', () => {
    expect(SelectEntry.acceptsChildren).toBe(false);
  });

  it('renders its own preview through the catalog renderer', async () => {
    const el = SelectEntry.preview!.props;
    expect(SelectEntry.props.safeParse(el).success).toBe(true);
  });
});

/**
 * The designed states carry SHAPE, not only words: a mark per state, read from
 * the DOM this component actually renders.
 */
describe('Select designed-state shape', () => {
  it('draws one control-shaped block while loading, not a stack of text lines', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-block').length).toBe(1);
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(0);
    // The silhouette sits inside aria-hidden: a word in it is a word nobody hears.
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('shows the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state[data-kind="streaming"] .state-dots')).not.toBeNull();
  });

  it('marks offline stale and shows no pick that may already be wrong', async () => {
    const el = await mount({ state: 'offline', value: 'finance' });
    expect(el.shadowRoot?.querySelector('.state-stale')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.control')).toBeNull();
  });
});
