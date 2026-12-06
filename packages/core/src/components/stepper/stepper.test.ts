import { describe, it, expect, beforeEach } from 'vitest';
import './stepper.js';
import { StepperEntry, type Step, type Stepper } from './stepper.js';

const STEPS: Step[] = [
  { id: 'audience', label: 'Who reads this briefing', status: 'done' },
  { id: 'weighting', label: 'What it should lead with', status: 'done' },
  { id: 'depth', label: 'How much context to carry', status: 'current' },
  { id: 'people', label: 'People and projects to watch', status: 'pending' },
];

async function mount(props: Partial<Stepper> = {}): Promise<Stepper> {
  const el = document.createElement('aui-stepper') as Stepper;
  Object.assign(el, { steps: STEPS, current: 'depth', ...props });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

function steps(el: Stepper): HTMLElement[] {
  return [...(el.shadowRoot?.querySelectorAll<HTMLElement>('.step') ?? [])];
}

function statuses(el: Stepper): (string | null)[] {
  return steps(el).map((step) => step.getAttribute('data-status'));
}

describe('Stepper element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders one item per step, in order, as an ordered list', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('ol.steps')).not.toBeNull();
    expect(steps(el)).toHaveLength(4);
    expect(steps(el)[0]?.textContent).toContain('Who reads this briefing');
  });

  it('renders all three statuses', async () => {
    const el = await mount();
    expect(statuses(el)).toEqual(['done', 'done', 'current', 'pending']);
  });

  it('marks the current step for assistive technology, and only that one', async () => {
    const el = await mount();
    const marked = steps(el).filter((step) => step.getAttribute('aria-current') === 'step');
    expect(marked).toHaveLength(1);
    expect(marked[0]?.textContent).toContain('How much context to carry');
  });

  it('lets current win over a stale status, leaving exactly one current step', async () => {
    // The ordinary disagreement: a host advances `current` and forgets the
    // per-step status. Two steps both rendering as current is the failure.
    const el = await mount({ current: 'people' });
    expect(statuses(el)).toEqual(['done', 'done', 'pending', 'current']);
  });

  it('falls back to pending for a missing or unrecognised status', async () => {
    const el = await mount({
      steps: [
        { id: 'a', label: 'No status at all' },
        // Cast the whole step: a host sending a status this element has never
        // heard of is exactly the case being proven.
        { id: 'b', label: 'Nonsense status', status: 'skipped' } as unknown as Step,
      ],
      current: '',
    });
    expect(statuses(el)).toEqual(['pending', 'pending']);
  });

  it('names every status in words, not colour alone', async () => {
    const el = await mount();
    const words = steps(el).map((step) => step.querySelector('.step-status')?.textContent?.trim());
    expect(words).toEqual(['Answered', 'Answered', 'Answering now', 'Not answered yet']);
  });

  it('counts what is answered so the length of the conversation is visible', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('.summary')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
      '2 of 4 answered',
    );
  });

  it('owns no control at all — the host moves the conversation on', async () => {
    const el = await mount();
    expect(el.shadowRoot?.querySelector('button, a[href], input, [tabindex]')).toBeNull();
  });

  it('keeps showing the last progress received when offline, with the notice beside it', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.steps')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelector('.state')?.hasAttribute('hidden')).toBe(false);
  });

  it('keeps showing the known steps while streaming, with the live indicator beside them', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.steps')?.hasAttribute('hidden')).toBe(false);
    expect(el.shadowRoot?.querySelectorAll('.state-dots i')).toHaveLength(3);
    expect(el.shadowRoot?.querySelector('.state-keep.state-reserved .steps')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('.state-keep-content')?.hasAttribute('inert')).toBe(false);
  });

  it('keeps the steps under the notice while loading, so the box is the list\'s own', async () => {
    // The reserved-size contract (docs/components/states.md, "Reserved
    // size"): an unreachable spacer rather than the steps replaced outright.
    const el = await mount({ state: 'loading' });
    expect(el.shadowRoot?.querySelector('.steps')?.hasAttribute('hidden')).toBe(false);
    const spacer = el.shadowRoot?.querySelector('.steps')?.closest('.state-keep-content');
    expect(spacer?.getAttribute('aria-hidden')).toBe('true');
    expect(spacer?.hasAttribute('inert')).toBe(true);
  });

  it('hides the steps and announces the designed state when they cannot be shown', async () => {
    const el = await mount({ state: 'error' });
    expect(el.shadowRoot?.querySelector('.steps')?.hasAttribute('hidden')).toBe(true);
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('coerces an unrecognised state to error rather than rendering a blank frame', async () => {
    const el = await mount({ state: 'done' as Stepper['state'] });
    expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('fails closed for malformed, duplicate, or stale controlled step identity', async () => {
    for (const props of [
      { steps: [{ id: '', label: 'Missing identity' }] },
      { steps: [{ id: 'a', label: 'First' }, { id: ' a ', label: 'Duplicate' }] },
      { steps: null as unknown as readonly Step[] },
      { current: 'missing' },
      {
        current: '',
        steps: [
          { id: 'a', label: 'First', status: 'current' },
          { id: 'b', label: 'Second', status: 'current' },
        ],
      },
    ] satisfies Array<Partial<Stepper>>) {
      const el = await mount(props);
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
      expect(steps(el)).toHaveLength(0);
    }
  });

  it('normalizes surrounding identity whitespace without creating a second current step', async () => {
    const el = await mount({
      current: ' a ',
      steps: [
        { id: ' a', label: 'Current' },
        { id: 'b', label: 'Later', status: 'current' },
      ],
    });
    expect(statuses(el)).toEqual(['current', 'pending']);
    expect(steps(el).filter((step) => step.getAttribute('aria-current') === 'step')).toHaveLength(1);
  });

  it('keeps controlled progress attached to identity across reorder', async () => {
    const el = await mount({ current: 'depth' });
    el.steps = [STEPS[3]!, STEPS[2]!, STEPS[0]!, STEPS[1]!];
    await el.updateComplete;
    const marked = steps(el).filter((step) => step.getAttribute('aria-current') === 'step');
    expect(marked).toHaveLength(1);
    expect(marked[0]?.textContent).toContain('How much context to carry');
  });

  it('bounds direct runtime input and derives the empty state', async () => {
    const oversized = Array.from({ length: 101 }, (_, index) => ({ id: String(index), label: `Step ${index}` }));
    const invalid = await mount({ steps: oversized, current: '' });
    expect(invalid.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    expect(steps(invalid)).toHaveLength(0);

    const empty = await mount({ steps: [], current: '' });
    expect(empty.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
  });

  it('stays display-only in both document directions', async () => {
    const el = await mount();
    for (const direction of ['ltr', 'rtl']) {
      el.setAttribute('dir', direction);
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('button, a[href], input, [tabindex]')).toBeNull();
      expect(statuses(el)).toEqual(['done', 'done', 'current', 'pending']);
    }
  });

  it('announces progress changes without making the display interactive', async () => {
    const el = await mount();
    const summary = el.shadowRoot?.querySelector('.summary');
    expect(summary?.getAttribute('aria-live')).toBe('polite');
    expect(summary?.getAttribute('aria-atomic')).toBe('true');
  });
});

describe('Stepper entry', () => {
  it('declares all five states', () => {
    for (const state of ['loading', 'streaming', 'empty', 'error', 'offline']) {
      expect(StepperEntry.states[state as 'loading']).toBeDefined();
    }
  });

  it('describes every prop', () => {
    for (const [, schema] of Object.entries(StepperEntry.props.shape)) {
      expect(schema.description).toBeTruthy();
    }
  });

  it('emits nothing and projects nothing — it is display only', () => {
    // Display only is the whole contract: a stepper that could move the
    // conversation would be a second driver of a flow the agent already runs,
    // and it is certainly not a place to put a decision (this repo's #18).
    expect(Object.keys(StepperEntry.events)).toEqual([]);
    expect(StepperEntry.acceptsChildren).toBe(false);
  });

  it('previews every step status so the sweeps render all three', () => {
    const previewed = (StepperEntry.preview!.props.steps as Step[]).map((step) => step.status);
    expect(new Set(previewed)).toEqual(new Set(['pending', 'current', 'done']));
  });

  it('rejects duplicate ids and oversized step sets at the schema boundary', () => {
    const base = { current: '', state: 'ready' as const };
    const duplicate = StepperEntry.props.safeParse({
      ...base,
      steps: [
        { id: 'a', label: 'First' },
        { id: ' a ', label: 'Second' },
      ],
    });
    expect(duplicate.success).toBe(false);

    const oversized = StepperEntry.props.safeParse({
      ...base,
      steps: Array.from({ length: 101 }, (_, index) => ({ id: String(index), label: `Step ${index}` })),
    });
    expect(oversized.success).toBe(false);
  });
});
