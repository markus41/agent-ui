import { beforeEach, describe, expect, it } from 'vitest';
import './flow.js';
import { FlowEntry, type Flow, type FlowStep } from './flow.js';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import { setLocaleContext } from '../../localization.js';

const STEPS: FlowStep[] = [
  { id: 'audience', label: 'Audience', status: 'completed' },
  { id: 'focus', label: 'Focus', description: 'Choose the decision this briefing should support.' },
  { id: 'cadence', label: 'Cadence', branch: 'For recurring briefings' },
];

async function mount(props: Partial<Flow> = {}): Promise<Flow> {
  const el = document.createElement('aui-flow') as Flow;
  Object.assign(el, {
    label: 'Set up your briefing',
    steps: STEPS,
    current: 'focus',
    canAdvance: true,
    allowBack: true,
    ...props,
  });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

/**
 * The flow's OWN controls. The shared state block renders its action as a real
 * button too, and counting that one here would report a component that has
 * correctly refused to navigate as one that still offers navigation.
 */
function buttons(el: Flow): HTMLButtonElement[] {
  return [
    ...(el.shadowRoot?.querySelectorAll<HTMLButtonElement>('button:not(.state-action)') ?? []),
  ];
}

describe('Flow element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders a labelled ordered sequence and marks only the current step', async () => {
    const el = await mount();
    const steps = [...(el.shadowRoot?.querySelectorAll<HTMLElement>('.step') ?? [])];
    expect(el.shadowRoot?.querySelector('nav')?.getAttribute('aria-label')).toBe('Set up your briefing');
    expect(steps).toHaveLength(3);
    expect(steps.map((step) => step.getAttribute('aria-current'))).toEqual([null, 'step', null]);
    expect(steps[2]?.textContent).toContain('For recurring briefings');
  });

  it('requests navigation with stable ids without mutating host-controlled current', async () => {
    const el = await mount();
    const requests: unknown[] = [];
    el.addEventListener('aui-flow-navigate', (event) => requests.push((event as CustomEvent).detail));

    buttons(el)[1]?.click();
    await el.updateComplete;

    expect(requests).toEqual([{ direction: 'next', from: 'focus', to: 'cadence' }]);
    expect(el.current).toBe('focus');

    el.current = 'cadence';
    await el.updateComplete;
    buttons(el)[0]?.click();
    await el.updateComplete;

    expect(requests).toEqual([
      { direction: 'next', from: 'focus', to: 'cadence' },
      { direction: 'back', from: 'cadence', to: 'focus' },
    ]);
    expect(el.current).toBe('cadence');
  });

  it('blocks Continue with an explicit reason but keeps Back available', async () => {
    const el = await mount({ canAdvance: false, blockedReason: 'Choose a focus before continuing.' });
    const [back, next] = buttons(el);
    expect(back?.disabled).toBe(false);
    expect(next?.disabled).toBe(true);
    const reason = el.shadowRoot?.querySelector('.blocked-reason');
    expect(reason?.textContent).toContain('Choose a focus');
    expect(next?.getAttribute('aria-describedby')).toBe(reason?.id);
    expect(reason!.compareDocumentPosition(next!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('supplies an accessible fallback when a disabled advance gate has no reason', async () => {
    const el = await mount({ canAdvance: false, blockedReason: '' });
    const [, next] = buttons(el);
    const reason = el.shadowRoot?.querySelector<HTMLElement>('.blocked-reason');
    expect(reason?.textContent).toContain('Complete the required information');
    expect(next?.disabled).toBe(true);
    expect(next?.getAttribute('aria-describedby')).toBe(reason?.id);
  });

  it('keeps a single current marker and gates completion too', async () => {
    const el = await mount({
      current: 'cadence',
      canAdvance: false,
      blockedReason: 'Resolve the current step before completing.',
      steps: [
        { id: 'audience', label: 'Audience', status: 'current' },
        STEPS[1]!,
        STEPS[2]!,
      ],
    });
    const requests: unknown[] = [];
    el.addEventListener('aui-flow-navigate', (event) => requests.push((event as CustomEvent).detail));
    expect(el.shadowRoot?.querySelectorAll('.step[aria-current="step"]')).toHaveLength(1);
    expect(buttons(el)[1]?.disabled).toBe(true);
    buttons(el)[1]?.click();
    expect(requests).toEqual([]);
  });

  it('reports completion at the final step without inventing another destination', async () => {
    const el = await mount({ current: 'cadence' });
    const requests: unknown[] = [];
    el.addEventListener('aui-flow-navigate', (event) => requests.push((event as CustomEvent).detail));
    const [, complete] = buttons(el);
    expect(complete?.textContent?.trim()).toBe('Complete');
    complete?.click();
    expect(requests).toEqual([{ direction: 'complete', from: 'cadence', to: 'cadence' }]);
  });

  it('fails closed when a controlled host supplies an obsolete id', async () => {
    const el = await mount({ current: 'removed-step' });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(buttons(el)).toHaveLength(0);
  });

  it('re-checks every action when controlled state changes before the DOM updates', async () => {
    const el = await mount({ current: 'cadence' });
    const requests: unknown[] = [];
    el.addEventListener('aui-flow-navigate', (event) => requests.push((event as CustomEvent).detail));
    const [back, complete] = buttons(el);

    el.canAdvance = false;
    complete?.click();
    el.state = 'offline';
    back?.click();

    expect(requests).toEqual([]);
    await el.updateComplete;
    expect(buttons(el).every((button) => button.disabled)).toBe(true);
  });

  it('keeps the native action focus stable across controlled LTR and RTL transitions', async () => {
    for (const direction of ['ltr', 'rtl']) {
      const el = await mount();
      el.setAttribute('dir', direction);
      const next = buttons(el)[1];
      next?.focus();

      el.current = 'cadence';
      await el.updateComplete;

      expect(el.shadowRoot?.activeElement).toBe(next);
      expect(next?.textContent?.trim()).toBe('Complete');
      expect(buttons(el).map((button) => button.textContent?.trim())).toEqual(['Back', 'Complete']);
      el.remove();
      expect(el.shadowRoot?.activeElement).toBeNull();
    }
  });

  it('uses an empty state for a ready flow without steps and errors on malformed data', async () => {
    const empty = await mount({ steps: [] });
    expect(empty.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    const invalid = await mount({ steps: [STEPS[0]!, STEPS[0]!] });
    expect(invalid.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const malformed = await mount({ steps: null as unknown as FlowStep[] });
    expect(malformed.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const oversized = await mount({
      current: '',
      steps: Array.from({ length: 101 }, (_, index) => ({ id: String(index), label: `Step ${index}` })),
    });
    expect(oversized.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('retains the current sequence during loading, streaming, and offline states', async () => {
    for (const state of ['loading', 'streaming', 'offline'] as const) {
      const el = await mount({ state });
      expect(el.shadowRoot?.querySelectorAll('.step')).toHaveLength(3);
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe(state);
      expect(buttons(el).every((button) => button.disabled)).toBe(true);
    }
  });

  it('localizes navigation, status, fallback, and accessible notice copy while preserving host text', async () => {
    const el = await mount({ canAdvance: false, blockedReason: 'Choose a focus before continuing.' });
    setLocaleContext(el, { messages: ({ id }) => `translated:${id}` });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('nav')?.getAttribute('aria-label')).toBe('Set up your briefing');
    expect(el.shadowRoot?.querySelector('.step-label')?.textContent).toBe('Audience');
    expect(el.shadowRoot?.querySelector('.blocked-reason')?.textContent?.trim()).toBe(
      'Choose a focus before continuing.',
    );
    expect(el.shadowRoot?.querySelector('.step-status')?.textContent).toBe('translated:flow.status.completed');
    expect(buttons(el).map((button) => button.textContent?.trim())).toEqual([
      'translated:flow.action.back',
      'translated:flow.action.continue',
    ]);

    el.state = 'streaming';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.notice-title')?.textContent).toBe(
      'translated:flow.state.streaming.title',
    );
    expect(el.shadowRoot?.querySelector('.state-notice')?.getAttribute('aria-label')).toBe(
      'translated:flow.stateNotice.withDetail',
    );

    el.state = 'error';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.state-title')?.textContent).toBe('translated:flow.state.error.title');
    expect(el.shadowRoot?.querySelector('.state-action')?.textContent).toBe('translated:flow.state.error.action');
  });
});

describe('Flow catalog entry', () => {
  it('declares every designed state, documented props, child projection, and its navigation event', () => {
    for (const state of REQUIRED_STATES) expect(FlowEntry.states[state]).toBeDefined();
    for (const schema of Object.values(FlowEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(FlowEntry.acceptsChildren).toBe(true);
    expect(FlowEntry.events.FlowNavigate?.browserName).toBe('aui-flow-navigate');
  });

  it('bounds and de-duplicates the public step schema', () => {
    const base = { label: 'Flow', current: '', canAdvance: true, state: 'ready' as const };
    expect(FlowEntry.props.safeParse({
      ...base,
      steps: [{ id: 'same', label: 'First' }, { id: ' same ', label: 'Second' }],
    }).success).toBe(false);
    expect(FlowEntry.props.safeParse({
      ...base,
      steps: Array.from({ length: 101 }, (_, index) => ({ id: String(index), label: `Step ${index}` })),
    }).success).toBe(false);
  });

  it('keeps its public adaptation surface intentionally small', () => {
    expect([...FlowEntry.parts].sort()).toEqual([
      'actions',
      'back',
      'blocked-reason',
      'continue',
      'heading',
      'marker',
      'panel',
      'root',
      'sequence',
      'state',
      'state-action',
      'state-glyph',
      'step',
      'steps',
    ]);
  });
});
