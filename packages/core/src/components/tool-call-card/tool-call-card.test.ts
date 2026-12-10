import { describe, it, expect, beforeEach } from 'vitest';
import './tool-call-card.js';
import styles from './tool-call-card.css?inline';
import { ToolCallCardEntry, TOOL_PHASES, type ToolCallCard } from './tool-call-card.js';
import { REQUIRED_STATES, assertStateCopy } from '@ahling_dev/agent-ui-core';
import { setLocaleContext } from '../../localization.js';

async function mount(props: Partial<ToolCallCard> = {}): Promise<ToolCallCard> {
  const el = document.createElement('aui-tool-call-card') as ToolCallCard;
  Object.assign(el, props);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function text(el: ToolCallCard, selector: string): string {
  return el.shadowRoot?.querySelector(selector)?.textContent?.trim() ?? '';
}

describe('ToolCallCard element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows the name of what was called, verbatim', async () => {
    const el = await mount({ toolName: 'get_pipeline' });
    expect(text(el, '.name')).toBe('get_pipeline');
  });

  it('reflects the phase so the stylesheet can colour it', async () => {
    const el = await mount({ toolName: 'x', phase: 'failed' });
    expect(el.shadowRoot?.querySelector('.card')?.getAttribute('data-phase')).toBe('failed');
  });

  it.each(TOOL_PHASES)('gives the %s phase a headline in plain language', async (phase) => {
    const el = await mount({ toolName: 'x', phase });
    expect(text(el, '.headline')).not.toBe('');
  });

  it('prefers the given summary over the phase headline', async () => {
    const el = await mount({ toolName: 'x', phase: 'running', summary: 'Reading last quarter' });
    expect(text(el, '.headline')).toBe('Reading last quarter');
  });

  it('coerces an unrecognised phase to queued rather than rendering nothing', async () => {
    const el = await mount({ toolName: 'x', phase: 'Running' as ToolCallCard['phase'] });
    expect(el.shadowRoot?.querySelector('.card')?.getAttribute('data-phase')).toBe('queued');
    expect(text(el, '.headline')).not.toBe('');
  });
});

describe('ToolCallCard duration', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it.each([
    [420, '420ms'],
    [1500, '1.5s'],
    [90_000, '2m'],
  ])('formats %ims as %s', async (ms, expected) => {
    const el = await mount({ toolName: 'x', durationMs: ms });
    expect(text(el, '.meta')).toBe(expected);
  });

  it('shows nothing when the duration is unknown', async () => {
    const el = await mount({ toolName: 'x' });
    expect(el.shadowRoot?.querySelector('.meta')).toBeNull();
  });

  it('shows nothing for a nonsensical duration rather than "NaNms"', async () => {
    const el = await mount({ toolName: 'x', durationMs: Number.NaN });
    expect(el.shadowRoot?.querySelector('.meta')).toBeNull();
  });
});

describe('ToolCallCard payloads', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('declares a private host preference default', () => {
    expect(ToolCallCardEntry.personalization?.parse({})).toEqual({
      defaultExpanded: false,
      showPayloads: false,
    });
  });

  it('formats an object payload as readable JSON', async () => {
    const el = await mount({
      toolName: 'x',
      defaultExpanded: true,
      showPayloads: true,
      input: { limit: 5 },
    });
    expect(text(el, 'pre')).toBe('{\n  "limit": 5\n}');
  });

  it('shows a string payload as given, without quoting it', async () => {
    const el = await mount({
      toolName: 'x',
      defaultExpanded: true,
      showPayloads: true,
      input: 'SELECT 1',
    });
    expect(text(el, 'pre')).toBe('SELECT 1');
  });

  it('labels the two payloads distinctly', async () => {
    const el = await mount({
      toolName: 'x',
      defaultExpanded: true,
      showPayloads: true,
      input: { a: 1 },
      output: { b: 2 },
    });
    const labels = [...(el.shadowRoot?.querySelectorAll('.section-label') ?? [])].map((n) =>
      n.textContent?.trim(),
    );
    expect(labels).toEqual(['Request', 'Result']);
  });

  it('still shows something for a payload JSON cannot serialise', async () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    const el = await mount({
      toolName: 'x',
      defaultExpanded: true,
      showPayloads: true,
      input: cyclic,
    });
    expect(text(el, 'pre')).not.toBe('');
  });

  it('hides payloads for a person who has turned them off', async () => {
    const el = await mount({
      toolName: 'x',
      defaultExpanded: true,
      showPayloads: false,
      input: { a: 1 },
      output: { b: 2 },
    });
    expect(el.shadowRoot?.querySelector('pre')).toBeNull();
  });

  it('keeps raw payloads private until a controlled host opts in', async () => {
    const el = await mount({
      toolName: 'x',
      defaultExpanded: true,
      input: { secret: 'not rendered' },
    });
    expect(el.showPayloads).toBe(false);
    expect(el.shadowRoot?.querySelector('pre')).toBeNull();
  });

  it('shows the error text only when the step actually failed', async () => {
    const failed = await mount({
      toolName: 'x',
      phase: 'failed',
      defaultExpanded: true,
      errorText: 'The invoice number does not exist.',
    });
    expect(text(failed, '.error-text')).toBe('The invoice number does not exist.');
    const running = await mount({
      toolName: 'x',
      phase: 'running',
      defaultExpanded: true,
      errorText: 'The invoice number does not exist.',
    });
    expect(running.shadowRoot?.querySelector('.error-text')).toBeNull();
  });
});

describe('ToolCallCard disclosure', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('starts collapsed by default', async () => {
    const el = await mount({ toolName: 'x', input: { a: 1 }, showPayloads: true });
    expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(true);
    expect(el.shadowRoot?.querySelector('.summary')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('starts open for a person who prefers it', async () => {
    const el = await mount({
      toolName: 'x',
      input: { a: 1 },
      defaultExpanded: true,
      showPayloads: true,
    });
    expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(false);
  });

  it('opens an approval request whatever the preference — you cannot approve what you cannot see', async () => {
    const el = await mount({ toolName: 'x', phase: 'awaiting-approval', defaultExpanded: false });
    expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(false);
  });

  it('lets an explicit collapse win over the approval override', async () => {
    const el = await mount({ toolName: 'x', phase: 'awaiting-approval' });
    (el.shadowRoot?.querySelector('.summary') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(true);
  });

  it('reveals a streamed approval after the person collapsed the running details', async () => {
    const el = await mount({
      toolName: 'send_invoice',
      phase: 'running',
      defaultExpanded: true,
      input: { invoice: 42 },
      showPayloads: true,
    });
    (el.shadowRoot?.querySelector('.summary') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(true);

    el.phase = 'awaiting-approval';
    await el.updateComplete;

    expect(el.shadowRoot?.querySelector('.summary')?.getAttribute('aria-expanded')).toBe('true');
    expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelectorAll('button.action')).toHaveLength(2);
  });

  it('does not carry a collapsed approval into a different streamed call', async () => {
    const el = await mount({ toolName: 'first_call', phase: 'awaiting-approval' });
    (el.shadowRoot?.querySelector('.summary') as HTMLButtonElement).click();
    await el.updateComplete;

    el.toolName = 'second_call';
    await el.updateComplete;

    expect(el.shadowRoot?.querySelector('.summary')?.getAttribute('aria-expanded')).toBe('true');
    expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(false);
  });

  it('toggles on press and keeps aria-expanded truthful', async () => {
    const el = await mount({ toolName: 'x', input: { a: 1 }, showPayloads: true });
    const summary = el.shadowRoot?.querySelector('.summary') as HTMLButtonElement;
    summary.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.summary')?.getAttribute('aria-expanded')).toBe('true');
    expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(false);
  });

  it('stays shut when opening it would reveal nothing', async () => {
    const el = await mount({ toolName: 'x', phase: 'succeeded', defaultExpanded: true });
    expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(true);
    const summary = el.shadowRoot?.querySelector<HTMLButtonElement>('.summary');
    expect(summary?.disabled).toBe(true);
    expect(summary?.hasAttribute('aria-expanded')).toBe(false);
  });
});

describe('ToolCallCard approval', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('offers both answers when a step is waiting on a person', async () => {
    const el = await mount({ toolName: 'send_invoice', phase: 'awaiting-approval' });
    const actions = [...(el.shadowRoot?.querySelectorAll('button.action') ?? [])].map((n) =>
      n.textContent?.trim(),
    );
    expect(actions).toHaveLength(2);
  });

  it.each(TOOL_PHASES.filter((p) => p !== 'awaiting-approval'))(
    'offers no answer in the %s phase',
    async (phase) => {
      const el = await mount({ toolName: 'x', phase, defaultExpanded: true, input: { a: 1 } });
      expect(el.shadowRoot?.querySelector('button.action')).toBeNull();
    },
  );

  it('reports approval with the name of what would run', async () => {
    const el = await mount({ toolName: 'send_invoice', phase: 'awaiting-approval' });
    const seen: unknown[] = [];
    el.addEventListener('aui-tool-action', (e) => seen.push((e as CustomEvent).detail));
    (el.shadowRoot?.querySelector('button.action') as HTMLButtonElement).click();
    expect(seen).toEqual([{ action: 'approve', toolName: 'send_invoice' }]);
  });

  it('reports a decline distinctly from an approval', async () => {
    const el = await mount({ toolName: 'send_invoice', phase: 'awaiting-approval' });
    const seen: unknown[] = [];
    el.addEventListener('aui-tool-action', (e) => seen.push((e as CustomEvent).detail));
    const buttons = [...(el.shadowRoot?.querySelectorAll('button.action') ?? [])] as HTMLButtonElement[];
    buttons[1]?.click();
    expect(seen).toEqual([{ action: 'decline', toolName: 'send_invoice' }]);
  });

  it('crosses the shadow boundary so a host can hear it', async () => {
    const el = await mount({ toolName: 'x', phase: 'awaiting-approval' });
    const seen: unknown[] = [];
    document.body.addEventListener('aui-tool-action', (e) => seen.push((e as CustomEvent).detail));
    (el.shadowRoot?.querySelector('button.action') as HTMLButtonElement).click();
    expect(seen).toHaveLength(1);
  });
});

describe('ToolCallCard states', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('shows the step and hides the state block when ready', async () => {
    const el = await mount({ toolName: 'x', state: 'ready' });
    expect(el.shadowRoot?.querySelector('.summary')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(true);
  });

  it.each(['loading', 'empty', 'error'])(
    'replaces the step in the %s state',
    async (state) => {
      const el = await mount({ toolName: 'x', state: state as ToolCallCard['state'] });
      expect(el.shadowRoot?.querySelector('.summary')?.hasAttribute('hidden')).toBe(true);
      expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(false);
    },
  );

  it.each(['streaming', 'offline'])(
    'keeps the step on screen beside the %s block',
    async (state) => {
      // The call's name and headline are already known in both: streaming
      // means the arguments are still being written, offline means the
      // outcome is unknown — neither is a reason to hide the step it happened
      // to. The summary is not pressable while it is not ready.
      const el = await mount({ toolName: 'x', state: state as ToolCallCard['state'] });
      const summary = el.shadowRoot?.querySelector<HTMLButtonElement>('.summary');
      expect(summary?.hasAttribute('hidden')).toBe(false);
      expect(summary?.disabled).toBe(true);
      expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(false);
    },
  );

  it.each(['streaming', 'offline'])(
    'the kept summary claims no disclosure it does not control in %s',
    async (state) => {
      // The body is shut in both states whatever the person last chose, so a
      // summary still reading "expanded" — to a screen reader through
      // aria-expanded, or to an eye through the rotated chevron — describes a
      // panel that is not there.
      const el = await mount({
        toolName: 'x',
        input: { a: 1 },
        showPayloads: true,
        defaultExpanded: true,
        state: state as ToolCallCard['state'],
      });
      const summary = el.shadowRoot?.querySelector<HTMLButtonElement>('.summary');
      expect(summary?.hasAttribute('aria-expanded')).toBe(false);
      expect(el.shadowRoot?.querySelector('.card')?.getAttribute('data-open')).toBe('false');
      expect(el.shadowRoot?.querySelector('.body')?.hasAttribute('hidden')).toBe(true);
    },
  );

  it('offers no pressable affordance while the summary is inert', async () => {
    // Read from the sheet, not from a computed style: the assertion is that
    // the hover highlight and the pointer cursor are SCOPED, and happy-dom
    // resolves neither :hover nor a shadow-root stylesheet.
    const sheet = styles.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(sheet).toContain('.summary:not([disabled]):hover');
    expect(sheet).not.toContain('.summary:hover');
    expect(sheet).toMatch(/\.summary\[disabled\]\s*\{[^}]*cursor:\s*default/);
  });

  it('draws the summary row over the payload panel while loading', async () => {
    const el = await mount({ toolName: 'x', state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelector('.sk-row > .sk-line')).not.toBeNull();
    expect(skeleton?.querySelector('.sk-block')).not.toBeNull();
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('draws the live indicator while streaming and the stale marker while offline', async () => {
    const streaming = await mount({ toolName: 'x', state: 'streaming' });
    expect(streaming.shadowRoot?.querySelector('.state .state-dots')).not.toBeNull();
    const offline = await mount({ toolName: 'x', state: 'offline' });
    expect(offline.shadowRoot?.querySelector('.state .state-stale:not([hidden])')).not.toBeNull();
  });

  it.each(['empty', 'error'])('gives the %s state its own glyph', async (state) => {
    const el = await mount({ toolName: 'x', state: state as ToolCallCard['state'] });
    expect(el.shadowRoot?.querySelector('.state [part~="state-glyph"]')).not.toBeNull();
  });

  it('announces an error assertively and everything else politely', async () => {
    const errored = await mount({ toolName: 'x', state: 'error' });
    expect(errored.shadowRoot?.querySelector('.state')?.getAttribute('role')).toBe('alert');
    const offline = await mount({ toolName: 'x', state: 'offline' });
    expect(offline.shadowRoot?.querySelector('.state')?.getAttribute('role')).toBe('status');
  });

  it('keeps the state node mounted across transitions so it can be announced', async () => {
    const el = await mount({ toolName: 'x', state: 'ready' });
    const first = el.shadowRoot?.querySelector('.state');
    el.state = 'offline';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.state')).toBe(first);
  });

  it('coerces an unrecognised state to error rather than throwing', async () => {
    const el = await mount({ toolName: 'x', state: 'done' as ToolCallCard['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('localizes chrome and state copy while preserving host-authored content', async () => {
    const el = await mount({
      toolName: 'send_invoice',
      phase: 'awaiting-approval',
      summary: 'Send invoice 42',
      input: { id: 42 },
      output: { queued: true },
      durationMs: 420,
      showPayloads: true,
    });
    setLocaleContext(el, { messages: ({ id }) => `translated:${id}` });
    await el.updateComplete;
    expect(text(el, '.name')).toBe('send_invoice');
    expect(text(el, '.headline')).toBe('Send invoice 42');
    expect(text(el, '.meta')).toBe('translated:toolCallCard.duration.milliseconds');
    expect([...el.shadowRoot!.querySelectorAll('.section-label')].map((node) => node.textContent?.trim())).toEqual([
      'translated:toolCallCard.section.input',
      'translated:toolCallCard.section.output',
    ]);
    expect([...el.shadowRoot!.querySelectorAll('button.action')].map((node) => node.textContent?.trim())).toEqual([
      'translated:toolCallCard.action.approve',
      'translated:toolCallCard.action.decline',
    ]);

    el.state = 'error';
    await el.updateComplete;
    expect(text(el, '.state-title')).toBe('translated:toolCallCard.state.error.title');
    expect(text(el, '.state-action')).toBe('translated:toolCallCard.state.error.action');
  });
});

describe('ToolCallCard catalog entry', () => {
  it('declares every required state', () => {
    for (const state of REQUIRED_STATES) {
      expect(ToolCallCardEntry.states[state]).toBeDefined();
    }
  });

  it('passes the state voice rules', () => {
    expect(() => assertStateCopy(ToolCallCardEntry.states)).not.toThrow();
  });

  it('describes every prop for the model that generates them', () => {
    for (const [name, schema] of Object.entries(ToolCallCardEntry.props.shape)) {
      expect(schema.description, `prop "${name}"`).toBeTruthy();
    }
  });

  it('offers personalization rather than opting out', () => {
    expect(ToolCallCardEntry.personalization).not.toBeNull();
  });

  it('renders the element the catalog names', () => {
    const rendered = ToolCallCardEntry.render({
      props: { toolName: 'x', phase: 'succeeded', state: 'ready' },
      children: () => null,
    });
    expect(String((rendered as { strings: string[] }).strings.join(''))).toContain(
      'aui-tool-call-card',
    );
  });

  it('forwards an approval to the declarative dispatch channel', async () => {
    document.body.innerHTML = '';
    const seen: unknown[] = [];
    const el = await mount({ toolName: 'send_invoice', phase: 'awaiting-approval' });
    // The catalog render() wires @aui-tool-action to dispatch; this asserts the
    // detail that would travel, using the element the catalog actually renders.
    el.addEventListener('aui-tool-action', (e) => seen.push((e as CustomEvent).detail));
    (el.shadowRoot?.querySelector('button.action') as HTMLButtonElement).click();
    expect(seen).toEqual([{ action: 'approve', toolName: 'send_invoice' }]);
  });
});
