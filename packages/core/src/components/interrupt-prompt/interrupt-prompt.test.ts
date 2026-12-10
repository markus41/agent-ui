import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './interrupt-prompt.js';
import { InterruptPromptEntry, type InterruptChoice, type InterruptPrompt } from './interrupt-prompt.js';
import { clearLocaleContext, setLocaleContext } from '../../localization.js';

const CHOICES: InterruptChoice[] = [
  { id: 'staging', label: 'Staging', description: 'Prepare a reversible validation deployment.' },
  { id: 'production', label: 'Production', description: 'Prepare the governed production plan.' },
];

async function mount(props: Partial<InterruptPrompt> = {}): Promise<InterruptPrompt> {
  const el = document.createElement('aui-interrupt-prompt') as InterruptPrompt;
  Object.assign(el, {
    promptId: 'deployment-target',
    question: 'Which deployment should the agent prepare?',
    context: 'Nothing will be deployed until you review the plan.',
    choices: CHOICES,
    selected: 'staging',
    canSubmit: true,
    ...props,
  });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('InterruptPrompt element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    clearLocaleContext(document);
  });

  it('routes default prompt and state copy through the message provider', async () => {
    setLocaleContext(document, { messages: ({ id }) => `[${id}]` });
    const ready = await mount();
    expect(ready.shadowRoot?.querySelector('.eyebrow')?.textContent).toBe('[interruptPrompt.eyebrow]');
    expect(ready.shadowRoot?.querySelector('.submit')?.textContent?.trim()).toBe('[interruptPrompt.continue]');
    expect(ready.shadowRoot?.querySelector('.cancel')?.textContent?.trim()).toBe('[interruptPrompt.cancel]');

    const error = await mount({ promptId: '' });
    expect(error.shadowRoot?.querySelector('.state-title')?.textContent).toBe('[interruptPrompt.state.error.title]');
    expect(error.shadowRoot?.querySelector('.state-detail')?.textContent).toBe('[interruptPrompt.state.error.detail]');
    expect(error.shadowRoot?.querySelector('.state-action')?.textContent).toBe('[interruptPrompt.state.error.action]');
  });

  it('renders a labelled checkpoint with one controlled selection', async () => {
    const el = await mount();
    const radios = [...(el.shadowRoot?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
    expect(el.shadowRoot?.querySelector('section')?.getAttribute('aria-labelledby')).toBe('interrupt-question');
    expect(radios.map((radio) => radio.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    expect(el.shadowRoot?.textContent).toContain('Nothing will be deployed');
  });

  it('requests a choice without mutating host-controlled selected', async () => {
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-interrupt-choice-requested', (event) => seen.push((event as CustomEvent).detail));
    el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.choice')[1]?.click();
    expect(seen).toEqual([{ promptId: 'deployment-target', id: 'production' }]);
    expect(el.selected).toBe('staging');
  });

  it('reports submit and cancel as requests without side effects', async () => {
    const el = await mount();
    const submitted: unknown[] = [];
    const cancelled: unknown[] = [];
    el.addEventListener('aui-interrupt-submit-requested', (event) => submitted.push((event as CustomEvent).detail));
    el.addEventListener('aui-interrupt-cancel-requested', (event) => cancelled.push((event as CustomEvent).detail));
    el.shadowRoot?.querySelector<HTMLButtonElement>('.submit')?.click();
    el.shadowRoot?.querySelector<HTMLButtonElement>('.cancel')?.click();
    expect(submitted).toEqual([{ promptId: 'deployment-target', selected: 'staging' }]);
    expect(cancelled).toEqual([{ promptId: 'deployment-target' }]);
    expect(el.selected).toBe('staging');
  });

  it('keeps submit disabled until host validation permits it', async () => {
    const el = await mount({ canSubmit: false });
    const submitted: unknown[] = [];
    el.addEventListener('aui-interrupt-submit-requested', (event) => submitted.push((event as CustomEvent).detail));
    const submit = el.shadowRoot?.querySelector<HTMLButtonElement>('.submit');
    expect(submit?.disabled).toBe(true);
    submit?.click();
    expect(submitted).toEqual([]);
  });

  it('blocks every request while busy, disabled, or outside the ready state', async () => {
    for (const props of [{ busy: true }, { disabled: true }, { state: 'offline' as const }]) {
      const el = await mount(props);
      const seen: string[] = [];
      for (const name of [
        'aui-interrupt-choice-requested',
        'aui-interrupt-submit-requested',
        'aui-interrupt-cancel-requested',
      ]) el.addEventListener(name, () => seen.push(name));

      const buttons = [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
      expect(buttons.every((button) => button.disabled)).toBe(true);
      expect(el.shadowRoot?.querySelector('section')?.getAttribute('aria-busy')).toBe(
        'busy' in props && props.busy ? 'true' : null,
      );
      buttons.forEach((button) => button.click());
      expect(seen).toEqual([]);
    }
  });

  it('exposes free text only as a host-owned named slot', async () => {
    const el = await mount({ choices: [], selected: '', allowFreeText: true });
    const input = document.createElement('textarea');
    input.slot = 'free-text';
    el.append(input);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('slot[name="free-text"]')).not.toBeNull();
    expect(input.getRootNode()).toBe(document);
  });

  it('uses an empty state for no answer route and errors on malformed controlled data', async () => {
    const empty = await mount({ choices: [], selected: '', allowFreeText: false });
    expect(empty.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    const invalid = await mount({ choices: [CHOICES[0]!, CHOICES[0]!] });
    expect(invalid.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const stale = await mount({ selected: 'missing' });
    expect(stale.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const invalidDescription = await mount({ choices: [{ id: 'bad', label: 'Bad', description: 4 as unknown as string }] });
    expect(invalidDescription.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const invalidCollection = await mount({ choices: null as unknown as InterruptChoice[] });
    expect(invalidCollection.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const unidentified = await mount({ promptId: '' });
    expect(unidentified.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const oversized = await mount({ question: 'q'.repeat(1_001) });
    expect(oversized.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const tooMany = await mount({
      choices: Array.from({ length: 51 }, (_, index) => ({ id: `choice-${index}`, label: `Choice ${index}` })),
      selected: '',
    });
    expect(tooMany.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('retains known content but disables requests during transient states', async () => {
    for (const state of ['loading', 'streaming', 'offline'] as const) {
      const el = await mount({ state });
      expect(el.shadowRoot?.querySelector('.question')?.textContent).toContain('Which deployment');
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
      expect([...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('button') ?? [])].every((button) => button.disabled)).toBe(true);
    }
  });

  it('requests the arrow-key radio without mutating the controlled answer', async () => {
    const el = await mount();
    const seen: unknown[] = [];
    el.addEventListener('aui-interrupt-choice-requested', (event) => seen.push((event as CustomEvent).detail));
    const radios = [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.choice') ?? [])];
    radios[0]?.focus();
    radios[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.activeElement).toBe(radios[1]);
    expect(seen).toEqual([{ promptId: 'deployment-target', id: 'production' }]);
    expect(el.selected).toBe('staging');
  });

  it('keeps roving focus controlled by the keyboard while selection awaits the host', async () => {
    const el = await mount();
    const radios = [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.choice') ?? [])];
    radios[0]?.focus();
    radios[0]?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    await el.updateComplete;
    expect(radios.map((radio) => radio.tabIndex)).toEqual([-1, 0]);
    expect(el.shadowRoot?.activeElement).toBe(radios[1]);
    expect(el.selected).toBe('staging');
  });

  it('resets roving focus when prompt identity changes, even when choice ids overlap', async () => {
    const el = await mount();
    let radios = [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.choice') ?? [])];
    radios[1]?.focus();
    radios[1]?.click();

    el.promptId = 'deployment-region';
    el.choices = [
      { id: 'production', label: 'West Europe' },
      { id: 'staging', label: 'East US' },
    ];
    el.selected = '';
    await el.updateComplete;

    radios = [...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.choice') ?? [])];
    expect(radios.map((radio) => radio.tabIndex)).toEqual([0, -1]);
    expect(el.shadowRoot?.activeElement).toBe(radios[0]);
  });

  it('drops deferred focus restoration when disconnected', async () => {
    const el = await mount();
    const radio = el.shadowRoot?.querySelectorAll<HTMLButtonElement>('.choice')[1];
    radio?.focus();
    el.promptId = 'replacement';
    el.remove();
    await el.updateComplete;
    expect(el.isConnected).toBe(false);
    expect(el.shadowRoot?.activeElement).toBeNull();
  });
});

describe('InterruptPrompt catalog entry', () => {
  it('declares every designed state, documented props, events, and host projection', () => {
    for (const state of REQUIRED_STATES) expect(InterruptPromptEntry.states[state]).toBeDefined();
    for (const schema of Object.values(InterruptPromptEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(InterruptPromptEntry.acceptsChildren).toBe(true);
    expect(Object.keys(InterruptPromptEntry.events)).toEqual(['ChoiceRequested', 'SubmitRequested', 'CancelRequested']);
    expect(InterruptPromptEntry.props.safeParse({
      promptId: 'deployment-target',
      question: 'Deploy?',
      choices: [CHOICES[0], CHOICES[0]],
      selected: 'staging',
      canSubmit: true,
      state: 'ready',
    }).success).toBe(false);
  });

  it('keeps its public adaptation surface explicit', () => {
    expect([...InterruptPromptEntry.parts].sort()).toEqual([
      'actions',
      'cancel',
      'choice',
      'choices',
      'context',
      'free-text',
      'heading',
      'indicator',
      'question',
      'response-status',
      'root',
      'state',
      'state-action',
      'state-glyph',
      'submit',
    ]);
  });
});


describe('InterruptPrompt state design', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    clearLocaleContext(document);
  });

  it('draws the question over the two controls while loading', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelector('.sk-line')).not.toBeNull();
    expect(skeleton?.querySelectorAll('.sk-row > .sk-line')).toHaveLength(2);
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the question on screen with the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.question')?.textContent).toContain('Which deployment');
    expect(el.shadowRoot?.querySelector('.state-notice .state-dots')).not.toBeNull();
  });

  it('marks the question stale under offline', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.question')?.textContent).toContain('Which deployment');
    expect(el.shadowRoot?.querySelector('.state-notice .state-stale:not([hidden])')).not.toBeNull();
  });

  it.each(['empty', 'error'] as const)('gives the %s state its own glyph', async (state) => {
    const el = await mount({ question: '', state });
    expect(el.shadowRoot?.querySelector('[part~="state-glyph"]')).not.toBeNull();
  });
});
