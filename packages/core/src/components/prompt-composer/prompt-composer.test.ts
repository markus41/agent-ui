import { describe, it, expect, beforeEach } from 'vitest';
import { html, render as renderLit } from 'lit';
import './prompt-composer.js';
import { PromptComposer as PromptComposerClass, PromptComposerEntry, type PromptComposer } from './prompt-composer.js';

/** The stylesheet the element actually adopts, read from the class that owns it. */
function stylesheet(): string {
  return (PromptComposerClass.styles as unknown as { cssText: string }[]).at(-1)!.cssText;
}

async function mount(props: Partial<PromptComposer> = {}): Promise<PromptComposer> {
  const el = document.createElement('aui-prompt-composer') as PromptComposer;
  Object.assign(el, { value: '', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function fieldOf(el: PromptComposer): HTMLTextAreaElement {
  return el.shadowRoot?.querySelector<HTMLTextAreaElement>('.field')!;
}

function sendOf(el: PromptComposer): HTMLButtonElement {
  return el.shadowRoot?.querySelector<HTMLButtonElement>('.send')!;
}

/** Types into the real control the way a person does: value, then `input`. */
async function type(el: PromptComposer, text: string): Promise<void> {
  const field = fieldOf(el);
  field.value = text;
  field.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  await el.updateComplete;
}

function pressEnter(
  el: PromptComposer,
  init: KeyboardEventInit = {},
): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key: 'Enter',
    bubbles: true,
    composed: true,
    cancelable: true,
    ...init,
  });
  fieldOf(el).dispatchEvent(event);
  return event;
}

function submissions(el: PromptComposer): unknown[] {
  const heard: unknown[] = [];
  el.addEventListener('aui-composer-submitted', (event) =>
    heard.push((event as CustomEvent).detail),
  );
  return heard;
}

describe('PromptComposer element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('carries its own accessible name, because nothing around it can name a control in another tree', async () => {
    const el = await mount({ label: 'Message' });
    expect(fieldOf(el).getAttribute('aria-label')).toBe('Message');
  });

  it('shows the value it was given', async () => {
    const el = await mount({ value: 'half a thought' });
    expect(fieldOf(el).value).toBe('half a thought');
  });

  it('follows the value the host sets, even after a person has typed', async () => {
    // The property binding is the point: bound as an attribute, `value` would
    // only be the textarea's DEFAULT, and a host restoring a draft after an
    // edit would silently fail to change what is on screen.
    const el = await mount({ value: 'first' });
    fieldOf(el).value = 'typed by hand';
    el.value = 'second';
    await el.updateComplete;
    expect(fieldOf(el).value).toBe('second');
  });

  it('focuses the real editing control through the public element contract', async () => {
    const el = await mount();

    el.focus({ preventScroll: true });

    expect(el.shadowRoot?.activeElement).toBe(fieldOf(el));
  });

  it('leaves focus alone when no editable control is available', async () => {
    const offline = await mount({ state: 'offline' });
    const disabled = await mount({ disabled: true });

    offline.focus();
    disabled.focus();

    expect(offline.shadowRoot?.activeElement).toBeNull();
    expect(disabled.shadowRoot?.activeElement).toBeNull();
  });

  it('reports what was typed, and holds it', async () => {
    const el = await mount();
    const heard: unknown[] = [];
    el.addEventListener('aui-composer-input-changed', (event) =>
      heard.push((event as CustomEvent).detail),
    );

    await type(el, 'what changed last week?');

    expect(el.value).toBe('what changed last week?');
    expect(heard).toEqual([{ value: 'what changed last week?' }]);
  });

  // -------------------------------------------------------------------------
  // Enter / Shift+Enter — the behaviour most often got wrong.
  // -------------------------------------------------------------------------

  it('submits on Enter', async () => {
    const el = await mount({ value: 'ship it' });
    const heard = submissions(el);

    const event = pressEnter(el);

    expect(heard).toEqual([{ value: 'ship it' }]);
    // Prevented, or the textarea inserts a newline into a box that was just
    // submitted — the two most visible halves of getting this wrong.
    expect(event.defaultPrevented).toBe(true);
  });

  it('inserts a newline on Shift+Enter, by leaving the key to the textarea', async () => {
    const el = await mount({ value: 'first line' });
    const heard = submissions(el);

    const event = pressEnter(el, { shiftKey: true });

    expect(heard).toEqual([]);
    // NOT prevented: the newline comes from the textarea's own default, which
    // is what keeps it from drifting away from what Enter does.
    expect(event.defaultPrevented).toBe(false);
  });

  it('does not submit an Enter that is confirming an IME candidate', async () => {
    // Without this, a composer is unusable in Japanese, Chinese and Korean:
    // the Enter that picks a candidate would send a half-typed word.
    const el = await mount({ value: 'にほんご' });
    const heard = submissions(el);

    const event = pressEnter(el, { isComposing: true });

    expect(heard).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });

  it('ignores every other key', async () => {
    const el = await mount({ value: 'ship it' });
    const heard = submissions(el);
    const event = new KeyboardEvent('keydown', {
      key: 'a',
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    fieldOf(el).dispatchEvent(event);
    expect(heard).toEqual([]);
    expect(event.defaultPrevented).toBe(false);
  });

  // -------------------------------------------------------------------------
  // What may and may not be submitted.
  // -------------------------------------------------------------------------

  it('cannot submit an empty box, by Enter or by the control', async () => {
    const el = await mount({ value: '' });
    const heard = submissions(el);

    pressEnter(el);
    sendOf(el).click();

    expect(heard).toEqual([]);
    expect(sendOf(el).disabled).toBe(true);
  });

  it('cannot submit whitespace alone', async () => {
    const el = await mount({ value: '   \n\t  ' });
    const heard = submissions(el);

    pressEnter(el);

    expect(heard).toEqual([]);
    expect(sendOf(el).disabled).toBe(true);
  });

  it('submits from the send control too', async () => {
    const el = await mount({ value: 'ship it' });
    const heard = submissions(el);
    sendOf(el).click();
    expect(heard).toEqual([{ value: 'ship it' }]);
  });

  it('clears the box after a submit, and reports the clear so a controlled host stays in step', async () => {
    const el = await mount({ value: 'ship it' });
    const changes: unknown[] = [];
    el.addEventListener('aui-composer-input-changed', (event) =>
      changes.push((event as CustomEvent).detail),
    );

    pressEnter(el);
    await el.updateComplete;

    expect(el.value).toBe('');
    expect(fieldOf(el).value).toBe('');
    // A host holding `value` in its own state and hearing only `submitted`
    // would render the sent text straight back into the box.
    expect(changes).toEqual([{ value: '' }]);
  });

  it('does not let completion of an older submit erase a replacement draft', async () => {
    const el = await mount({ value: 'first' });
    el.addEventListener('aui-composer-submitted', () => {
      el.value = 'next';
    });
    pressEnter(el);
    await el.updateComplete;
    expect(el.value).toBe('next');
    expect(fieldOf(el).value).toBe('next');
  });

  it('does not finish a submit after a listener disconnects it', async () => {
    const el = await mount({ value: 'ship it' });
    const changes: unknown[] = [];
    el.addEventListener('aui-composer-input-changed', (event) =>
      changes.push((event as CustomEvent).detail),
    );
    el.addEventListener('aui-composer-submitted', () => el.remove());
    pressEnter(el);
    expect(el.value).toBe('ship it');
    expect(changes).toEqual([]);
  });

  it('reports a submit beyond its own shadow root, where a host can hear it', async () => {
    const el = await mount({ value: 'ship it' });
    const heard: unknown[] = [];
    document.body.addEventListener('aui-composer-submitted', (event) =>
      heard.push((event as CustomEvent).detail),
    );
    pressEnter(el);
    expect(heard).toEqual([{ value: 'ship it' }]);
  });

  // -------------------------------------------------------------------------
  // busy and disabled.
  // -------------------------------------------------------------------------

  it('keeps the send control named and reachable while busy, and drops the second attempt', async () => {
    const el = await mount({ value: 'ship it', busy: true, sendLabel: 'Send' });
    const heard = submissions(el);

    pressEnter(el);
    sendOf(el).click();

    expect(heard).toEqual([]);
    expect(sendOf(el).getAttribute('aria-busy')).toBe('true');
    // The label survives the wait. A control that becomes a bare spinner has
    // no accessible name left during exactly the interval a person is most
    // likely to be asking what is going on.
    expect(sendOf(el).textContent?.trim()).toBe('Send');
    expect(sendOf(el).disabled).toBe(false);
    expect(sendOf(el).getAttribute('aria-disabled')).toBe('true');
    expect(el.shadowRoot?.querySelector('.root')?.getAttribute('aria-busy')).toBe('true');
  });

  it('drops aria-busy once the wait is over rather than asserting aria-busy="false"', async () => {
    const el = await mount({ value: 'ship it', busy: true });
    el.busy = false;
    await el.updateComplete;
    expect(sendOf(el).hasAttribute('aria-busy')).toBe(false);
  });

  it('takes disabled out of action entirely', async () => {
    const el = await mount({ value: 'ship it', disabled: true });
    const heard = submissions(el);

    pressEnter(el);
    sendOf(el).click();

    expect(heard).toEqual([]);
    expect(fieldOf(el).disabled).toBe(true);
    expect(sendOf(el).disabled).toBe(true);
    expect(el.shadowRoot?.querySelector('.root')?.getAttribute('aria-disabled')).toBe('true');
    expect(el.shadowRoot?.querySelector('.toolbar')?.hasAttribute('inert')).toBe(true);
  });

  it('restores host state when an input event arrives while disabled', async () => {
    const el = await mount({ value: 'held', disabled: true });
    const changes: unknown[] = [];
    el.addEventListener('aui-composer-input-changed', (event) =>
      changes.push((event as CustomEvent).detail),
    );
    fieldOf(el).value = 'injected';
    fieldOf(el).dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    expect(el.value).toBe('held');
    expect(fieldOf(el).value).toBe('held');
    expect(changes).toEqual([]);
  });

  // -------------------------------------------------------------------------
  // Growth.
  // -------------------------------------------------------------------------

  it('grows to fit what is in it, measured after releasing its own height', async () => {
    const el = await mount({ value: 'one line' });
    const field = fieldOf(el);
    Object.defineProperty(field, 'scrollHeight', { configurable: true, value: 96 });

    await type(el, 'one line\ntwo lines\nthree lines');

    expect(field.style.height).toBe('96px');
  });

  it('leaves the box alone when the layout engine can report nothing', async () => {
    // An unmeasurable box (a hidden subtree, a non-rendering environment) is
    // not an empty one, and collapsing it to 0px would be worse than leaving
    // it at its CSS size.
    const el = await mount({ value: 'one line' });
    const field = fieldOf(el);
    Object.defineProperty(field, 'scrollHeight', { configurable: true, value: 0 });

    await type(el, 'still here');

    expect(field.style.height).toBe('auto');
  });

  it('caps its growth in the stylesheet and scrolls inside itself', () => {
    // The ceiling is CSS, not a number in the element: one place decides it,
    // and it is the place that can see the density tokens it is built from.
    //
    // Read from the class's own `styles` rather than a mounted `<style>` tag —
    // the element adopts a constructable stylesheet wherever the platform has
    // one, so the tag is empty and an assertion against it would pass by
    // finding nothing rather than by finding the rule.
    expect(stylesheet()).toMatch(/max-block-size:\s*calc\(var\(--aui-space-6/);
    expect(stylesheet()).toMatch(/overflow-y:\s*auto/);
  });

  // -------------------------------------------------------------------------
  // Chrome.
  // -------------------------------------------------------------------------

  it('offers the toolbar floor as a named slot, inside the same object as the text', async () => {
    const el = await mount();
    const slot = el.shadowRoot?.querySelector<HTMLSlotElement>('slot[name="toolbar"]');
    expect(slot).not.toBeNull();
    // Inside the bordered container, not a sibling of it — that is the whole
    // difference between one object and a textarea with controls near it.
    expect(el.shadowRoot?.querySelector('.root .toolbar')?.contains(slot!)).toBe(true);
    expect(el.shadowRoot?.querySelector('.root .field')).not.toBeNull();
  });

  it('forwards stable selectors to the actual native controls and nowhere else', async () => {
    const el = await mount({
      textareaTestId: 'chat-composer-input',
      sendTestId: 'chat-composer-send',
    });

    expect(fieldOf(el).dataset.testid).toBe('chat-composer-input');
    expect(sendOf(el).dataset.testid).toBe('chat-composer-send');
    expect(el.hasAttribute('textarea-test-id')).toBe(false);
    expect(el.hasAttribute('send-test-id')).toBe(false);
  });

  it('omits selector strings that could be parsed as markup or executable attributes', async () => {
    const el = await mount({
      textareaTestId: 'input" onfocus="window.executed=true',
      sendTestId: '<img src=x onerror=window.executed=true>',
    });

    expect(fieldOf(el).hasAttribute('data-testid')).toBe(false);
    expect(sendOf(el).hasAttribute('data-testid')).toBe(false);
    expect(el.shadowRoot?.querySelector('img')).toBeNull();
  });

  it('restores inner selectors after the ready controls remount', async () => {
    const el = await mount({
      textareaTestId: 'chat-composer-input',
      sendTestId: 'chat-composer-send',
    });
    el.state = 'offline';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.field')).toBeNull();

    el.state = 'ready';
    await el.updateComplete;
    expect(fieldOf(el).dataset.testid).toBe('chat-composer-input');
    expect(sendOf(el).dataset.testid).toBe('chat-composer-send');
  });

  it('projects attachment rows into a labelled, bounded group that follows disabled state', async () => {
    const el = await mount();
    const attachment = document.createElement('button');
    attachment.slot = 'attachments';
    attachment.textContent = 'Remove report.pdf';
    el.append(attachment);
    await el.updateComplete;
    await Promise.resolve();
    await el.updateComplete;

    const group = el.shadowRoot?.querySelector<HTMLElement>('.attachments');
    const slot = group?.querySelector<HTMLSlotElement>('slot[name="attachments"]');
    expect(group?.hidden).toBe(false);
    expect(group?.getAttribute('role')).toBe('group');
    expect(group?.getAttribute('aria-label')).toBe('Attachments');
    expect(slot?.assignedElements()).toEqual([attachment]);

    el.disabled = true;
    await el.updateComplete;
    expect(group?.hasAttribute('inert')).toBe(true);

    attachment.remove();
    await Promise.resolve();
    await el.updateComplete;
    expect(group?.hidden).toBe(true);
  });

  it('keeps the send glyph decorative and inert while the visible label names the button', async () => {
    const el = await mount({ value: 'Ship it', sendLabel: 'Send message' });
    const glyph = document.createElement('button');
    glyph.slot = 'send-glyph';
    glyph.textContent = 'unsafe nested control';
    el.append(glyph);
    await el.updateComplete;

    const wrapper = el.shadowRoot?.querySelector<HTMLElement>('.send-glyph');
    expect(wrapper?.getAttribute('aria-hidden')).toBe('true');
    expect(wrapper?.hasAttribute('inert')).toBe(true);
    expect(wrapper?.querySelector<HTMLSlotElement>('slot')?.assignedElements()).toEqual([glyph]);
    expect(sendOf(el).textContent?.trim()).toContain('Send message');
  });

  it('hides the disclaimer line rather than rendering an empty one', async () => {
    const shown = await mount({ disclaimer: 'Answers can be wrong.' });
    const line = shown.shadowRoot?.querySelector('.disclaimer');
    expect(line?.hasAttribute('hidden')).toBe(false);
    expect(line?.textContent?.trim()).toBe('Answers can be wrong.');

    const bare = await mount({ disclaimer: '   ' });
    expect(bare.shadowRoot?.querySelector('.disclaimer')?.hasAttribute('hidden')).toBe(true);
  });

  it('carries a length limit only when there is one', async () => {
    const capped = await mount({ maxlength: 4000 });
    expect(fieldOf(capped).getAttribute('maxlength')).toBe('4000');

    // 0 means unlimited. Written through as maxlength="0" it would mean the
    // opposite: a box nothing can be typed into.
    const uncapped = await mount({ maxlength: 0 });
    expect(fieldOf(uncapped).hasAttribute('maxlength')).toBe(false);
  });

  it('does not submit an API-supplied value beyond the field limit', async () => {
    const el = await mount({ value: '12345', maxlength: 4 });
    const heard = submissions(el);
    pressEnter(el);
    sendOf(el).click();
    expect(heard).toEqual([]);
    expect(sendOf(el).disabled).toBe(true);
    expect(fieldOf(el).getAttribute('aria-invalid')).toBe('true');
  });

  it('names the toolbar that bounds projected attachment actions', async () => {
    const el = await mount();
    const toolbar = el.shadowRoot?.querySelector('.toolbar');
    expect(toolbar?.getAttribute('role')).toBe('toolbar');
    expect(toolbar?.getAttribute('aria-label')).toBe('Message actions');
  });

  it('omits the placeholder attribute rather than rendering an empty example', async () => {
    const shown = await mount({ placeholder: 'Ask about this workspace' });
    expect(fieldOf(shown).getAttribute('placeholder')).toBe('Ask about this workspace');

    const bare = await mount({ placeholder: '' });
    expect(fieldOf(bare).hasAttribute('placeholder')).toBe(false);
  });

  it('announces the shortcut it actually implements', async () => {
    const el = await mount();
    expect(fieldOf(el).getAttribute('aria-keyshortcuts')).toBe('Enter');
  });

  // -------------------------------------------------------------------------
  // States.
  // -------------------------------------------------------------------------

  it('shows the designed state instead of the box when not ready', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.field')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('offline');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'typing' as PromptComposer['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('refuses to render a box nobody can name', async () => {
    const el = await mount({ label: '  ' });
    expect(el.shadowRoot?.querySelector('.field')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });
});

describe('PromptComposer entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(PromptComposerEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(PromptComposerEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('declares exactly the parts it emits', () => {
    expect(PromptComposerEntry.parts).toEqual([
      'root',
      'field',
      'attachments',
      'toolbar',
      'actions',
      'send',
      'send-glyph',
      'send-label',
      'disclaimer',
      'state',
      'state-glyph',
      'state-action',
    ]);
  });

  it('reports text and never a decision', async () => {
    // A composer may own its own control: losing one loses a DRAFT, which can
    // be typed again. What it emits is text, with nothing in it that could
    // authorise anything.
    expect(Object.keys(PromptComposerEntry.events).sort()).toEqual(['InputChanged', 'Submitted']);
    expect(Object.keys(PromptComposerEntry.events.Submitted!.detail.shape)).toEqual(['value']);
    expect(Object.keys(PromptComposerEntry.events.InputChanged!.detail.shape)).toEqual(['value']);
  });

  it('names its events distinctly from every other control in the catalog', async () => {
    // TextInput already emits `aui-input-changed`. Two entries sharing a
    // browser event name collide in generated consumer bindings, where the
    // registration is global rather than per element.
    const { TextInputEntry } = await import('../text-input/text-input.js');
    expect(PromptComposerEntry.events.InputChanged!.browserName).not.toBe(
      TextInputEntry.events.InputChanged!.browserName,
    );
  });

  it('projects children — the toolbar floor is the host"s', () => {
    expect(PromptComposerEntry.acceptsChildren).toBe(true);
  });

  it('publishes named composition slots and keeps inner selectors outside model-authored props', () => {
    expect(PromptComposerEntry.a2uiEligibility).toBe('a2ui-eligible');
    expect(PromptComposerEntry.slots).toEqual([
      expect.objectContaining({ name: 'toolbar' }),
      expect.objectContaining({ name: 'attachments' }),
      expect.objectContaining({ name: 'send-glyph' }),
    ]);
    const parsed = PromptComposerEntry.props.parse({
      value: 'Ship it',
      state: 'ready',
      textareaTestId: 'model-input',
      sendTestId: 'model-send',
    });
    expect(parsed).not.toHaveProperty('textareaTestId');
    expect(parsed).not.toHaveProperty('sendTestId');
    expect(
      PromptComposerEntry.elementProperties.find(({ name }) => name === 'textareaTestId')
        ?.description,
    ).toContain('Controlled-only');
  });

  it('routes declarative named children through safe light-DOM wrappers', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    const output = PromptComposerEntry.render({
      props: PromptComposerEntry.props.parse({ value: 'Ship it', state: 'ready' }),
      children: (name) => html`<span data-child=${name}>${name}</span>`,
    });
    renderLit(output, container);
    const el = container.querySelector('aui-prompt-composer') as PromptComposer;
    await el.updateComplete;

    expect(el.querySelector('[slot="toolbar"]')?.textContent).toContain('toolbar');
    expect(el.querySelector('[slot="attachments"]')?.textContent).toContain('attachments');
    const glyph = el.querySelector<HTMLElement>('[slot="send-glyph"]');
    expect(glyph?.textContent).toContain('send-glyph');
    expect(glyph?.hasAttribute('inert')).toBe(true);
    expect(glyph?.getAttribute('aria-hidden')).toBe('true');
  });
});


describe('PromptComposer state design', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('draws the input area over the toolbar row while loading', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelector('.sk-block')).not.toBeNull();
    expect(skeleton?.querySelectorAll('.sk-row > .sk-line')).toHaveLength(2);
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('draws the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.state .state-dots')).not.toBeNull();
  });

  it('keeps the box under the notice while arriving, so the surface does not grow', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): an unreachable spacer while loading, readable while streaming.
    const loading = await mount({ state: 'loading' });
    const spacer = loading.shadowRoot?.querySelector('.root')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
    const streaming = await mount({ state: 'streaming' });
    expect(streaming.shadowRoot?.querySelector('.state-keep.state-reserved .root')).not.toBeNull();
    expect(streaming.shadowRoot?.querySelector('.state-keep-content')?.hasAttribute('inert')).toBe(false);
  });

  it('marks the send control busy and drops a press while streaming', async () => {
    const el = await mount({ value: 'Draft still arriving', state: 'streaming' });
    const send = el.shadowRoot?.querySelector<HTMLButtonElement>('.send');
    expect(send?.getAttribute('aria-busy')).toBe('true');
    expect(send?.disabled).toBe(false);
    const submitted: unknown[] = [];
    el.addEventListener('aui-composer-submitted', (event) => submitted.push((event as CustomEvent).detail));
    send?.click();
    expect(submitted).toEqual([]);
    expect(el.value).toBe('Draft still arriving');
  });

  it('does not keep a box a person could type into under offline', async () => {
    // A composer's value is an intent that has not been sent. Left on screen
    // beside a dropped connection it reads as a draft that is safe to submit,
    // which is the one thing offline cannot promise.
    const el = await mount({ value: 'Draft nobody sent', state: 'offline' });
    expect(el.shadowRoot?.querySelector('.field')).toBeNull();
    expect(el.shadowRoot?.querySelector('.state .state-stale:not([hidden])')).not.toBeNull();
  });

  it.each(['empty', 'error'] as const)('gives the %s state its own glyph', async (state) => {
    const el = await mount({ state });
    expect(el.shadowRoot?.querySelector('.state [part~="state-glyph"]')).not.toBeNull();
  });
});
