// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import axe from 'axe-core';
import './textarea.js';
import {
  MAX_TEXTAREA_LENGTH,
  Textarea as TextareaClass,
  TextareaEntry,
  type Textarea,
} from './textarea.js';

async function mount(props: Partial<Textarea> = {}): Promise<Textarea> {
  const el = document.createElement('aui-textarea') as Textarea;
  Object.assign(el, { label: 'Handoff notes', value: 'Host value', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function controlOf(el: Textarea): HTMLTextAreaElement {
  return el.shadowRoot?.querySelector<HTMLTextAreaElement>('.control')!;
}

describe('Textarea element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('uses a native textarea with a visible programmatic label', async () => {
    const el = await mount({ label: 'Handoff notes' });
    const label = el.shadowRoot?.querySelector<HTMLLabelElement>('.label');
    expect(controlOf(el).tagName).toBe('TEXTAREA');
    expect(label?.htmlFor).toBe(controlOf(el).id);
    expect(label?.textContent).toContain('Handoff notes');
  });

  it('keeps stable scoped IDs on the label, control, help, and error', async () => {
    const el = await mount({ help: 'Include an owner.' });
    const ids = ['textarea-label', 'textarea-control', 'textarea-help', 'textarea-error'];
    const original = ids.map((id) => el.shadowRoot?.getElementById(id));

    el.error = 'An owner is required.';
    await el.updateComplete;

    expect(ids.map((id) => el.shadowRoot?.getElementById(id))).toEqual(original);
    expect(controlOf(el).getAttribute('aria-describedby')).toBe('textarea-help textarea-error');
  });

  it('links help and errors only while those plain-text descriptions exist', async () => {
    const el = await mount({ help: 'Include an owner.', error: 'An owner is required.' });
    expect(controlOf(el).getAttribute('aria-describedby')).toBe('textarea-help textarea-error');
    expect(controlOf(el).getAttribute('aria-invalid')).toBe('true');
    expect(el.shadowRoot?.querySelector('.error')?.getAttribute('role')).toBe('alert');

    el.help = '';
    el.error = '';
    await el.updateComplete;
    expect(controlOf(el).hasAttribute('aria-describedby')).toBe(false);
    expect(controlOf(el).hasAttribute('aria-invalid')).toBe(false);
  });

  it('reports input and change requests without mutating the host value', async () => {
    const el = await mount({ value: 'Host value' });
    const inputRequests: unknown[] = [];
    const changeRequests: unknown[] = [];
    el.addEventListener('aui-textarea-input-requested', (event) =>
      inputRequests.push((event as CustomEvent).detail),
    );
    el.addEventListener('aui-textarea-change-requested', (event) =>
      changeRequests.push((event as CustomEvent).detail),
    );

    const control = controlOf(el);
    control.value = 'Proposed value';
    control.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(el.value).toBe('Host value');
    expect(control.value).toBe('Host value');
    expect(inputRequests).toEqual([{ value: 'Proposed value' }]);

    control.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    expect(el.value).toBe('Host value');
    expect(changeRequests).toEqual([{ value: 'Proposed value' }]);
  });

  it('lets a synchronous host accept a requested value', async () => {
    const el = await mount({ value: 'Before' });
    el.addEventListener('aui-textarea-input-requested', (event) => {
      el.value = (event as CustomEvent<{ value: string }>).detail.value;
    });
    const control = controlOf(el);
    control.value = 'Accepted';
    control.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(el.value).toBe('Accepted');
    expect(controlOf(el).value).toBe('Accepted');
  });

  it('does not report an obsolete proposal after the host replaces the value', async () => {
    const el = await mount({ value: 'Before' });
    const changes: unknown[] = [];
    el.addEventListener('aui-textarea-change-requested', (event) =>
      changes.push((event as CustomEvent).detail),
    );
    const control = controlOf(el);
    control.value = 'First proposal';
    control.dispatchEvent(new Event('input', { bubbles: true, composed: true }));

    el.value = 'Host replacement';
    await el.updateComplete;
    controlOf(el).dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    expect(changes).toEqual([{ value: 'Host replacement' }]);
  });

  it('drops an unfinished proposal across disconnect and reconnect', async () => {
    const el = await mount({ value: 'Host value' });
    const changes: unknown[] = [];
    el.addEventListener('aui-textarea-change-requested', (event) =>
      changes.push((event as CustomEvent).detail),
    );
    const control = controlOf(el);
    control.value = 'Proposal before disconnect';
    control.dispatchEvent(new Event('input', { bubbles: true, composed: true }));

    el.remove();
    document.body.append(el);
    await el.updateComplete;
    controlOf(el).value = 'Proposal after reconnect';
    controlOf(el).dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    expect(changes).toEqual([{ value: 'Proposal after reconnect' }]);
  });

  it('emits composed request events that a host outside the shadow root can hear', async () => {
    const el = await mount();
    const heard: unknown[] = [];
    document.body.addEventListener('aui-textarea-input-requested', (event) =>
      heard.push((event as CustomEvent).detail),
    );
    const control = controlOf(el);
    control.value = 'Outside';
    control.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(heard).toEqual([{ value: 'Outside' }]);
  });

  it('applies required, disabled, and readonly as distinct native semantics', async () => {
    const el = await mount({ required: true, disabled: true, readOnly: true });
    const control = controlOf(el);
    expect(control.required).toBe(true);
    expect(control.disabled).toBe(true);
    expect(control.readOnly).toBe(true);
  });

  it('keeps browser spell decoration deterministic by default and supports explicit opt-in', async () => {
    const deterministic = await mount();
    expect(deterministic.spellcheck).toBe(false);
    expect(controlOf(deterministic).spellcheck).toBe(false);

    const checked = await mount({ spellcheck: true });
    expect(checked.spellcheck).toBe(true);
    expect(controlOf(checked).spellcheck).toBe(true);
  });

  it('keeps native resize painting deterministic by default and supports explicit opt-in', async () => {
    const deterministic = await mount();
    expect(deterministic.resizable).toBe(false);
    expect(deterministic.hasAttribute('resizable')).toBe(false);

    const resizable = await mount({ resizable: true });
    expect(resizable.hasAttribute('resizable')).toBe(true);
  });

  it('rejects synthetic edits while disabled or readonly', async () => {
    for (const props of [{ disabled: true }, { readOnly: true }]) {
      const el = await mount(props);
      const requests: Event[] = [];
      el.addEventListener('aui-textarea-input-requested', (event) => requests.push(event));
      el.addEventListener('aui-textarea-change-requested', (event) => requests.push(event));
      const control = controlOf(el);
      control.value = 'Synthetic edit';
      control.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      control.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      expect(requests).toEqual([]);
      expect(control.value).toBe('Host value');
      el.remove();
    }
  });

  it('constrains runtime rows while the catalog rejects out-of-range rows', async () => {
    expect(controlOf(await mount({ rows: 1 })).getAttribute('rows')).toBe('2');
    expect(controlOf(await mount({ rows: 99 })).getAttribute('rows')).toBe('20');
    expect(controlOf(await mount({ rows: Number.NaN })).getAttribute('rows')).toBe('4');
    expect(TextareaEntry.props.safeParse({ label: 'Notes', value: '', rows: 1, state: 'ready' }).success).toBe(false);
    expect(TextareaEntry.props.safeParse({ label: 'Notes', value: '', rows: 20, state: 'ready' }).success).toBe(true);
  });

  it('bounds native and synthetic proposals without truncating the host value', async () => {
    const el = await mount({ value: 'Authoritative host value', maxlength: 5 });
    const proposals: unknown[] = [];
    el.addEventListener('aui-textarea-input-requested', (event) =>
      proposals.push((event as CustomEvent).detail),
    );
    expect(controlOf(el).maxLength).toBe(5);
    expect(controlOf(el).value).toBe('Authoritative host value');

    controlOf(el).value = '123456789';
    controlOf(el).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(proposals).toEqual([{ value: '12345' }]);
    expect(controlOf(el).value).toBe('Authoritative host value');
  });

  it('leaves explicit maxlength zero unlimited, including values beyond the bounded ceiling', async () => {
    const value = 'x'.repeat(MAX_TEXTAREA_LENGTH + 1);
    const el = await mount({ value, maxlength: 0 });
    const proposals: unknown[] = [];
    el.addEventListener('aui-textarea-input-requested', (event) =>
      proposals.push((event as CustomEvent).detail),
    );

    expect(controlOf(el).hasAttribute('maxlength')).toBe(false);
    expect(controlOf(el).value).toBe(value);
    expect(controlOf(el).validity.tooLong).toBe(false);
    controlOf(el).value = value;
    controlOf(el).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(proposals).toEqual([{ value }]);
    expect(TextareaEntry.props.safeParse({ label: 'Notes', value, maxlength: 0, state: 'ready' }).success).toBe(true);
  });

  it('focuses its native control through the public custom-element focus contract', async () => {
    const el = await mount();
    el.focus();
    expect(el.shadowRoot?.activeElement).toBe(controlOf(el));
  });

  it('caps runtime and catalog length limits at the embedded-content ceiling', async () => {
    expect(controlOf(await mount({ maxlength: Number.POSITIVE_INFINITY })).maxLength).toBe(4_000);
    expect(controlOf(await mount({ maxlength: MAX_TEXTAREA_LENGTH + 1 })).maxLength).toBe(MAX_TEXTAREA_LENGTH);
    expect(TextareaEntry.props.safeParse({
      label: 'Notes',
      value: '',
      maxlength: MAX_TEXTAREA_LENGTH + 1,
      state: 'ready',
    }).success).toBe(false);
    expect(TextareaEntry.props.safeParse({
      label: 'Notes',
      value: '',
      maxlength: 0,
      state: 'ready',
    }).success).toBe(true);
  });

  it('does not leak its shadow control into native form submission', async () => {
    const form = document.createElement('form');
    const el = document.createElement('aui-textarea') as Textarea;
    Object.assign(el, { label: 'Notes', value: 'Host value' });
    form.append(el);
    document.body.append(form);
    await el.updateComplete;

    expect([...new FormData(form).entries()]).toEqual([]);
  });

  it('renders hostile-looking content as inert text', async () => {
    const el = await mount({
      label: '<img src=x onerror=alert(1)>',
      help: '<script>alert(1)</script>',
      error: '<a href="https://example.com">leave</a>',
      value: '<b>plain text</b>',
    });
    expect(el.shadowRoot?.querySelector('img, script, a, b')).toBeNull();
    expect(controlOf(el).value).toBe('<b>plain text</b>');
  });

  it('shows designed states and rejects an unnamed ready control', async () => {
    const offline = await mount({ state: 'offline' });
    expect(offline.shadowRoot?.querySelector('.control')).toBeNull();
    expect(offline.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('offline');

    const unnamed = await mount({ label: '', state: 'ready' });
    expect(unnamed.shadowRoot?.querySelector('.control')).toBeNull();
    expect(unnamed.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('Textarea entry', () => {
  it('is axe-clean in every designed state', async () => {
    const failures: string[] = [];
    for (const state of ['ready', 'loading', 'streaming', 'empty', 'error', 'offline'] as const) {
      const el = await mount({ state });
      const results = await axe.run(el, {
        rules: {
          'color-contrast': { enabled: false },
          'target-size': { enabled: false },
        },
      });
      failures.push(...results.violations.map((violation) => `[${state}] ${violation.id}`));
      el.remove();
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('describes every prop and all five non-ready states', () => {
    for (const schema of Object.values(TextareaEntry.props.shape)) expect(schema.description).toBeTruthy();
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(TextareaEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('declares exactly the parts it emits and no child projection', () => {
    expect(TextareaEntry.parts).toEqual(['root', 'label', 'help', 'control', 'error', 'state', 'state-glyph', 'state-action']);
    expect(TextareaEntry.acceptsChildren).toBe(false);
  });

  it('catalogs both controlled request boundaries', () => {
    expect(TextareaEntry.events.InputRequested?.browserName).toBe('aui-textarea-input-requested');
    expect(TextareaEntry.events.ChangeRequested?.browserName).toBe('aui-textarea-change-requested');
    expect(Object.keys(TextareaEntry.events.InputRequested!.detail.shape)).toEqual(['value']);
    expect(Object.keys(TextareaEntry.events.ChangeRequested!.detail.shape)).toEqual(['value']);
  });

  it('provides a complete valid preview', () => {
    expect(TextareaEntry.props.safeParse(TextareaEntry.preview!.props).success).toBe(true);
    expect(TextareaEntry.props.safeParse({ label: '   ', value: '', state: 'ready' }).success).toBe(false);
    expect(TextareaEntry.preview!.props.spellcheck).toBe(false);
    expect(TextareaEntry.preview!.props.resizable).toBe(false);
    expect(TextareaEntry.preview!.props.maxlength).toBe(4_000);
  });

  it('reserves the five-row ready footprint for arrival-state geometry', () => {
    const css = (TextareaClass.styles as unknown as { cssText: string }[]).at(-1)!.cssText;
    expect(css.match(/var\(--aui-space-6, 32px\)/g)).toHaveLength(10);
    expect(css).not.toContain('min-block-size: inherit');
    expect(css).not.toContain('var(--aui-space-6, 32px) * 5');
  });

  it('removes the nondeterministic native resize painter unless explicitly enabled', () => {
    const css = (TextareaClass.styles as unknown as { cssText: string }[]).at(-1)!.cssText;
    expect(css).toContain('resize: none');
    expect(css).toContain(':host([resizable]) .control');
    expect(css).toContain('resize: vertical');
  });
});

/**
 * The designed states carry SHAPE, not only words: a mark per state, read from
 * the DOM this component actually renders.
 */
describe('Textarea designed-state shape', () => {
  it('draws the label line above a box-shaped block while loading', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-line').length).toBe(1);
    expect(skeleton?.querySelectorAll('.sk-block').length).toBe(1);
    // The silhouette sits inside aria-hidden: a word in it is a word nobody hears.
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('shows the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state[data-kind="streaming"] .state-dots')).not.toBeNull();
  });

  it('marks offline stale and takes the box away, since what was typed is not saved', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.state-stale')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.control')).toBeNull();
  });
});
