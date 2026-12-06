import { describe, it, expect, beforeEach } from 'vitest';
import './field.js';
import '../text-input/text-input.js';
import { FieldEntry, type Field } from './field.js';
import type { TextInput } from '../text-input/text-input.js';

type MountOptions = {
  readonly props?: Partial<Field>;
  /** Light-DOM children to project, exactly as a host would supply them. */
  readonly children?: readonly Element[];
};

async function mount({ props = {}, children = [] }: MountOptions = {}): Promise<Field> {
  const el = document.createElement('aui-field') as Field;
  Object.assign(el, { label: 'Work email', ...props });
  el.append(...children);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function node(el: Field, selector: string): Element | null {
  return el.shadowRoot?.querySelector(selector) ?? null;
}

function text(el: Field, selector: string): string {
  return node(el, selector)?.textContent?.trim() ?? '';
}

describe('Field element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('names the control it wraps', async () => {
    const el = await mount({ props: { label: 'Work email' } });
    expect(text(el, '.label')).toContain('Work email');
  });

  it('focuses its one projected native control when its visible label is clicked', async () => {
    const control = document.createElement('input');
    const el = await mount({ children: [control] });
    (node(el, '.label') as HTMLElement).click();
    expect(document.activeElement).toBe(control);
  });

  it('uses the projected component public focus contract across both shadow boundaries', async () => {
    const control = document.createElement('aui-text-input') as TextInput;
    control.label = 'Work email';
    const el = await mount({ children: [control] });
    await control.updateComplete;
    (node(el, '.label') as HTMLElement).click();
    expect(document.activeElement).toBe(control);
    expect(control.shadowRoot?.activeElement).toBe(control.shadowRoot?.querySelector('.input'));
  });

  it('does not focus a disabled projected control', async () => {
    const control = document.createElement('input');
    control.disabled = true;
    const el = await mount({ children: [control] });
    (node(el, '.label') as HTMLElement).click();
    expect(document.activeElement).not.toBe(control);
  });

  it('keeps stable scoped IDs on its label, hint, and error nodes', async () => {
    const el = await mount({ props: { hint: 'Use a company address.' } });
    const ids = ['field-label', 'field-hint', 'field-error'];
    const original = ids.map((id) => el.shadowRoot?.getElementById(id));

    el.error = 'This address is already in use.';
    await el.updateComplete;

    expect(ids.map((id) => el.shadowRoot?.getElementById(id))).toEqual(original);
  });

  it('shows the hint, and hides the line when there is none', async () => {
    const hinted = await mount({ props: { hint: 'We use this to send the invitation.' } });
    expect(text(hinted, '.hint')).toBe('We use this to send the invitation.');
    expect(node(hinted, '.hint')?.hasAttribute('hidden')).toBe(false);

    const bare = await mount();
    expect(bare.shadowRoot?.querySelector('.hint')?.hasAttribute('hidden')).toBe(true);
  });

  it('announces the error as an alert rather than leaving it to be noticed', async () => {
    // role="alert" is assertive: an answer that has just been rejected is the
    // one thing on this surface that has earned an interruption.
    const el = await mount({ props: { error: 'This address is missing an @.' } });
    expect(node(el, '.error')?.getAttribute('role')).toBe('alert');
    expect(text(el, '.error')).toBe('This address is missing an @.');
  });

  it('keeps the error node mounted while it is empty, so a later error is announced', async () => {
    // A live region that is created at the same moment its text arrives is
    // announced far less reliably than one already in the tree whose CONTENT
    // changes. Hidden, not absent, is the difference.
    const el = await mount();
    const error = node(el, '.error');
    expect(error).not.toBeNull();
    expect(error?.hasAttribute('hidden')).toBe(true);

    el.error = 'This address is missing an @.';
    await el.updateComplete;
    expect(node(el, '.error')).toBe(error);
    expect(error?.hasAttribute('hidden')).toBe(false);
  });

  it('marks the required asterisk as decoration, because it is not the signal', async () => {
    const el = await mount({ props: { required: true } });
    const marker = node(el, '.required');
    expect(marker?.getAttribute('aria-hidden')).toBe('true');
    expect(marker?.hasAttribute('hidden')).toBe(false);
  });

  it('tells the projected control that it is required, and stops when it is not', async () => {
    // The asterisk is visual; aria-required on the control is what a reader who
    // never sees it actually meets. It has to arrive AND be withdrawn.
    const control = document.createElement('input');
    const el = await mount({ props: { required: true }, children: [control] });
    expect(control.getAttribute('aria-required')).toBe('true');

    el.required = false;
    await el.updateComplete;
    expect(control.hasAttribute('aria-required')).toBe(false);
  });

  it('marks the projected control invalid while there is an error, and clears it after', async () => {
    const control = document.createElement('input');
    const el = await mount({ props: { error: 'This address is missing an @.' }, children: [control] });
    expect(control.getAttribute('aria-invalid')).toBe('true');

    el.error = '';
    await el.updateComplete;
    // Cleared, not set to "false": no aria-invalid and aria-invalid="false"
    // are different assertions, and a stale one misleads the same reader.
    expect(control.hasAttribute('aria-invalid')).toBe(false);
  });

  it('restores host-owned ARIA values when its own assertions end', async () => {
    const control = document.createElement('input');
    control.setAttribute('aria-required', 'false');
    control.setAttribute('aria-invalid', 'grammar');
    const el = await mount({
      props: { required: true, error: 'This address is missing an @.' },
      children: [control],
    });
    expect(control.getAttribute('aria-required')).toBe('true');
    expect(control.getAttribute('aria-invalid')).toBe('true');

    el.required = false;
    el.error = '';
    await el.updateComplete;
    expect(control.getAttribute('aria-required')).toBe('false');
    expect(control.getAttribute('aria-invalid')).toBe('grammar');
  });

  it('restores owned ARIA when a control leaves the slot or the field disconnects', async () => {
    const control = document.createElement('input');
    const el = await mount({ props: { required: true }, children: [control] });
    expect(control.getAttribute('aria-required')).toBe('true');

    control.slot = 'elsewhere';
    el.requestUpdate();
    await el.updateComplete;
    expect(control.hasAttribute('aria-required')).toBe(false);

    control.removeAttribute('slot');
    el.requestUpdate();
    await el.updateComplete;
    expect(control.getAttribute('aria-required')).toBe('true');

    el.remove();
    expect(control.hasAttribute('aria-required')).toBe(false);
    document.body.append(el);
    await el.updateComplete;
    expect(control.getAttribute('aria-required')).toBe('true');
  });

  it('wires a control that arrives after the first render', async () => {
    const el = await mount({ props: { required: true } });
    const control = document.createElement('input');
    el.append(control);
    el.requestUpdate();
    await el.updateComplete;
    expect(control.getAttribute('aria-required')).toBe('true');
  });

  it('leaves a child addressed to another slot alone', async () => {
    // Only the default slot's occupants are the control this field describes.
    const elsewhere = document.createElement('span');
    elsewhere.setAttribute('slot', 'somewhere-else');
    await mount({ props: { required: true }, children: [elsewhere] });
    expect(elsewhere.hasAttribute('aria-required')).toBe(false);
  });

  it('keeps the question in the tree as the reserved-box spacer while loading, inert and hidden in ink', async () => {
    // Not removed from the DOM any more: the reserved-size contract keeps
    // the real question in the tree as the spacer, so its box is the one
    // measured (`docs/components/states.md`, "Reserved size"); the wrapper
    // around it hides its ink and takes it out of the tab order instead.
    const el = await mount({ props: { state: 'loading' } });
    const spacer = node(el, '.state-keep-content');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.querySelector('.field')).not.toBeNull();
    expect(node(el, '.state')?.getAttribute('data-kind')).toBe('loading');
    expect(text(el, '.state-title')).not.toBe('');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ props: { state: 'pending' as Field['state'] } });
    expect(node(el, '.state')?.getAttribute('data-kind')).toBe('error');
    // U-018: the block carries no role; the assertive channel is the announcer.
    expect(node(el, '.state')?.hasAttribute('role')).toBe(false);
    expect(node(el, '.surface-live-alert')?.getAttribute('role')).toBe('alert');
    expect(node(el, '.surface-live-region')?.textContent).toBe('');
  });
});

describe('Field entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(FieldEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(FieldEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('projects the control rather than drawing one', () => {
    expect(FieldEntry.acceptsChildren).toBe(true);
  });

  it('declares exactly the parts it emits', () => {
    expect(FieldEntry.parts).toEqual(['root', 'label', 'hint', 'error', 'state', 'state-glyph', 'state-action']);
  });

  it('emits nothing at all — a wrapper decides nothing', () => {
    expect(Object.keys(FieldEntry.events)).toEqual([]);
  });
});

/**
 * The designed states carry SHAPE, not only words. These read the rendered DOM
 * for the mark each state owns, so a silhouette that regressed to the generic
 * three lines, or a streaming state that stopped moving, fails here rather
 * than in a screenshot nobody reads.
 */
describe('Field designed-state shape', () => {
  it('draws the label line above a control-shaped block while loading', async () => {
    const el = await mount({ props: { state: 'loading' } });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(1);
    expect(skeleton?.querySelectorAll('.sk-block').length).toBe(1);
    // The silhouette sits inside aria-hidden: a word in it is a word nobody hears.
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('adds the hint line to the silhouette only when the field has a hint', async () => {
    // renderReady hides the hint paragraph when `hint` is empty, so a fixed
    // two-part silhouette would stand a line SHORT of every field that has one.
    const el = await mount({ props: { state: 'loading', hint: 'We only use this to reply.' } });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(2);
    expect(skeleton?.querySelectorAll('.sk-block').length).toBe(1);
    expect(skeleton?.textContent?.trim()).toBe('');
    el.state = 'ready';
    await el.updateComplete;
    expect(node(el, '.hint')?.hasAttribute('hidden')).toBe(false);
  });

  it('shows the live indicator while streaming', async () => {
    const el = await mount({ props: { state: 'streaming' } });
    expect(node(el, '.state[data-kind="streaming"] .state-dots')).not.toBeNull();
  });

  it('marks offline stale and keeps no half-answered control on screen', async () => {
    const el = await mount({ props: { state: 'offline' } });
    expect(node(el, '.state-stale')?.hasAttribute('hidden')).toBe(false);
    // The slot is gone with the ready layout, so no answer that is no longer
    // being saved stays on screen looking accepted.
    expect(node(el, 'slot')).toBeNull();
  });
});
