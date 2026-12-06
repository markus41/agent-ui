import { describe, it, expect, beforeEach } from 'vitest';
import './checkbox.js';
import { CheckboxEntry, type Checkbox } from './checkbox.js';

async function mount(props: Partial<Checkbox> = {}): Promise<Checkbox> {
  const el = document.createElement('aui-checkbox') as Checkbox;
  Object.assign(el, { label: 'Include archived documents', checked: false, ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function controlOf(el: Checkbox): HTMLInputElement {
  return el.shadowRoot?.querySelector<HTMLInputElement>('.control')!;
}

/** Ticks by hand the way a person would, then fires the event the browser fires. */
async function tick(el: Checkbox, checked: boolean): Promise<void> {
  const input = controlOf(el);
  input.checked = checked;
  input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  await el.updateComplete;
}

describe('Checkbox element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('carries its own accessible name, because a wrapper"s label cannot cross a shadow boundary', async () => {
    const el = await mount({ label: 'Include archived documents' });
    expect(controlOf(el).getAttribute('aria-label')).toBe('Include archived documents');
  });

  it('shows the same words a person can read and click', async () => {
    const el = await mount({ label: 'Include archived documents' });
    expect(el.shadowRoot?.querySelector('.label')?.textContent?.trim()).toBe(
      'Include archived documents',
    );
  });

  it('shows the state it was given', async () => {
    const el = await mount({ checked: true });
    expect(controlOf(el).checked).toBe(true);
  });

  it('follows the state the host sets, even after a person has ticked', async () => {
    // The property binding is the point: bound as an attribute, `checked` would
    // only be the input"s DEFAULT, and a host correcting it after a tick would
    // silently fail to change what is on screen.
    const el = await mount({ checked: false });
    await tick(el, true);

    el.checked = false;
    await el.updateComplete;
    expect(controlOf(el).checked).toBe(false);
  });

  it('reports what was proposed without mutating the host-confirmed answer', async () => {
    const el = await mount({ checked: false });
    const detail: unknown[] = [];
    el.addEventListener('aui-checked-changed', (event) =>
      detail.push((event as CustomEvent).detail),
    );

    await tick(el, true);

    expect(el.checked).toBe(false);
    expect(controlOf(el).checked).toBe(false);
    expect(detail).toEqual([{ checked: true }]);
  });

  it('reports the change beyond its own shadow root, where a host can hear it', async () => {
    const el = await mount();
    const heard: unknown[] = [];
    document.body.addEventListener('aui-checked-changed', (event) =>
      heard.push((event as CustomEvent).detail),
    );
    await tick(el, true);
    expect(heard).toEqual([{ checked: true }]);
  });

  it('sets indeterminate as a DOM PROPERTY, which is the only place it exists', async () => {
    // There is no `indeterminate` attribute and no `:checked` state that
    // describes a half-ticked box. Drawn with a class alone, the control would
    // announce a plain "not ticked" — the opposite of what it means.
    const el = await mount({ indeterminate: true, checked: false });
    expect(controlOf(el).indeterminate).toBe(true);
  });

  it('announces the half-ticked answer as aria-checked="mixed"', async () => {
    const el = await mount({ indeterminate: true, checked: false });
    expect(controlOf(el).getAttribute('aria-checked')).toBe('mixed');
  });

  it('leaves aria-checked off when the native state already says it', async () => {
    // An aria-checked that contradicts a native checkbox"s own state is a
    // defect, not a belt-and-braces. "mixed" is the one value the native state
    // cannot express on its own, so it is the only one asserted here.
    const on = await mount({ checked: true });
    expect(on.shadowRoot?.querySelector('.control')?.hasAttribute('aria-checked')).toBe(false);

    const off = await mount({ checked: false });
    expect(off.shadowRoot?.querySelector('.control')?.hasAttribute('aria-checked')).toBe(false);
  });

  it('preserves a host-confirmed mixed answer until the host accepts the proposal', async () => {
    const el = await mount({ indeterminate: true, checked: false });
    await tick(el, true);

    expect(el.indeterminate).toBe(true);
    expect(controlOf(el).indeterminate).toBe(true);
    expect(controlOf(el).getAttribute('aria-checked')).toBe('mixed');
  });

  it('announces a rejected answer as aria-invalid, and drops it when the answer is accepted', async () => {
    const el = await mount({ invalid: true });
    expect(controlOf(el).getAttribute('aria-invalid')).toBe('true');

    el.invalid = false;
    await el.updateComplete;
    expect(controlOf(el).hasAttribute('aria-invalid')).toBe(false);
  });

  it('takes the box out of action when disabled', async () => {
    const el = await mount({ disabled: true });
    const detail: unknown[] = [];
    el.addEventListener('aui-checked-changed', (event) => detail.push((event as CustomEvent).detail));
    expect(controlOf(el).disabled).toBe(true);
    await tick(el, true);
    expect(el.checked).toBe(false);
    expect(controlOf(el).checked).toBe(false);
    expect(detail).toEqual([]);
  });

  it('keeps a readonly answer focusable, restores it, and emits no proposal', async () => {
    const el = await mount({ checked: false, readOnly: true });
    const detail: unknown[] = [];
    el.addEventListener('aui-checked-changed', (event) => detail.push((event as CustomEvent).detail));
    expect(controlOf(el).disabled).toBe(false);
    expect(controlOf(el).getAttribute('aria-readonly')).toBe('true');
    controlOf(el).click();
    await el.updateComplete;
    expect(controlOf(el).checked).toBe(false);
    await tick(el, true);
    expect(el.checked).toBe(false);
    expect(controlOf(el).checked).toBe(false);
    expect(detail).toEqual([]);
  });

  it('does not treat a tick as a native form submit', async () => {
    const form = document.createElement('form');
    const el = await mount();
    form.append(el);
    let submissions = 0;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submissions += 1;
    });
    await tick(el, true);
    expect(controlOf(el).type).toBe('checkbox');
    expect(submissions).toBe(0);
  });

  it('does not accumulate change handlers across disconnect and reconnect', async () => {
    const el = await mount();
    const detail: unknown[] = [];
    el.addEventListener('aui-checked-changed', (event) => detail.push((event as CustomEvent).detail));
    el.remove();
    document.body.append(el);
    await el.updateComplete;
    await tick(el, true);
    expect(detail).toEqual([{ checked: true }]);
  });

  it('shows the error state rather than an unlabelled square', async () => {
    // A box with no words is invisible to a screen reader and looks deliberate
    // to everyone else. The honest answer names what is missing.
    const el = await mount({ label: '   ' });
    expect(el.shadowRoot?.querySelector('.control')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('shows the designed state instead of the box when not ready', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.control')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('offline');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'ticking' as Checkbox['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('Checkbox entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(CheckboxEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(CheckboxEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits', () => {
    expect(CheckboxEntry.parts).toEqual(['root', 'control', 'label', 'state', 'state-glyph', 'state-action']);
  });

  it('reports an answer and never a decision', () => {
    // An answer widget may own its control; a consent gate may not. What this
    // emits is a tick, with nothing in it that could authorise anything.
    expect(Object.keys(CheckboxEntry.events)).toEqual(['CheckedChanged']);
    expect(Object.keys(CheckboxEntry.events.CheckedChanged!.detail.shape)).toEqual(['checked']);
  });

  it('keeps consent vocabulary out of its own default copy', () => {
    // The preview is prompt surface: a default labelled "I approve" would teach
    // every generated screen to put an approval inside a shadow root, which is
    // the one thing ActionCard exists to prevent (this repo"s issue #18).
    const words = `${CheckboxEntry.preview!.props.label as string}`.toLowerCase();
    for (const phrase of ['approve', 'allow', 'confirm', 'authorise', 'consent', 'permit']) {
      expect(words).not.toContain(phrase);
    }
  });

  it('projects no children — a checkbox is its own content', () => {
    expect(CheckboxEntry.acceptsChildren).toBe(false);
  });

  it('bounds generated labels and rejects blank names', () => {
    const base = CheckboxEntry.preview!.props;
    expect(CheckboxEntry.props.safeParse({ ...base, label: '   ' }).success).toBe(false);
    expect(CheckboxEntry.props.safeParse({ ...base, label: 'x'.repeat(201) }).success).toBe(false);
  });
});

describe('Checkbox stylesheet', () => {
  it('retains native focus and forced-colors states', async () => {
    const el = await mount();
    const stylesheet = [...(el.shadowRoot?.adoptedStyleSheets ?? [])]
      .flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText))
      .join('\n');
    expect(stylesheet).toContain(':focus-visible');
    expect(stylesheet).toContain('forced-colors');
    expect(stylesheet).toContain('[disabled]');
    expect(stylesheet).toContain('[readonly]');
  });
});

/**
 * The designed states carry SHAPE, not only words: a mark per state, read from
 * the DOM this component actually renders.
 */
describe('Checkbox designed-state shape', () => {
  it('draws the box beside the words while loading, as one row', async () => {
    const el = await mount({ state: 'loading' });
    const row = el.shadowRoot?.querySelector('.state-skeleton .sk-row');
    expect(row?.querySelectorAll('.sk-block').length).toBe(1);
    expect(row?.querySelectorAll('.sk-line').length).toBe(1);
    // The silhouette sits inside aria-hidden: a word in it is a word nobody hears.
    expect(el.shadowRoot?.querySelector('.state-skeleton')?.textContent?.trim()).toBe('');
  });

  it('keeps the row as an unreachable spacer while loading, so the box is the row\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): the real row stays in flow so a list of options does not
    // reflow the moment one starts loading, and is `inert` and `aria-hidden`
    // because it is last render's box, not this one's.
    const el = await mount({ state: 'loading' });
    const spacer = el.shadowRoot?.querySelector('.control')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
  });

  it('shows the live indicator while streaming, and keeps the box reachable but inert to a tick', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state[data-kind="streaming"] .state-dots')).not.toBeNull();
    const control = el.shadowRoot?.querySelector<HTMLInputElement>('.control')!;
    expect(control.closest('.state-keep-content')?.hasAttribute('inert')).toBe(false);
    let seen = 0;
    el.addEventListener('aui-checked-changed', () => (seen += 1));
    control.click();
    expect(seen).toBe(0);
  });

  it('marks offline stale and shows no tick that may already be wrong', async () => {
    const el = await mount({ state: 'offline', checked: true });
    expect(el.shadowRoot?.querySelector('.state-stale')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.control')).toBeNull();
  });
});
