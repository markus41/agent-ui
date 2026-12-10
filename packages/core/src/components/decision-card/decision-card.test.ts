import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './decision-card.js';
import { DecisionCardEntry, type DecisionCard } from './decision-card.js';
import styles from './decision-card.css?inline';
import { setLocaleContext } from '../../localization.js';

async function mount(props: Partial<DecisionCard> = {}): Promise<DecisionCard> {
  const el = document.createElement('aui-decision-card') as DecisionCard;
  Object.assign(el, {
    summary: 'Cancel the "Weekly sync" meeting on Thursday',
    question: 'What would you like to do with this?',
    decision: 'pending',
    ...props,
  });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('DecisionCard element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders a labelled decision request with the opening question', async () => {
    const el = await mount();
    const root = el.shadowRoot?.querySelector('section');
    expect(root?.getAttribute('aria-labelledby')).toBe('decision-card-summary');
    expect(root?.getAttribute('aria-describedby')).toBe('decision-card-status');
    expect(root?.getAttribute('data-decision')).toBe('pending');
    expect(el.shadowRoot?.querySelector('.summary')?.textContent).toContain('Weekly sync');
    expect(el.shadowRoot?.querySelector('.question')?.textContent).toContain('What would you like to do');
  });

  it('asks the question and shows the notice only while a decision is pending', async () => {
    const pending = await mount();
    expect(pending.shadowRoot?.querySelector('.question')).not.toBeNull();
    expect(pending.shadowRoot?.querySelector('slot[name="notice"]')).not.toBeNull();

    const decided = await mount({ decision: 'approved' });
    expect(decided.shadowRoot?.querySelector('.question')).toBeNull();
    expect(decided.shadowRoot?.querySelector('.notice')).toBeNull();
  });

  it('projects headline, preview, details and recovery as host-owned light DOM, always available', async () => {
    const el = await mount({ decision: 'approved', execution: 'failed' });
    const headline = document.createElement('span');
    headline.slot = 'headline';
    headline.textContent = 'Cancelling for you and 4 attendees';
    const preview = document.createElement('p');
    preview.slot = 'preview';
    preview.textContent = 'A cancellation notice will be sent to all attendees.';
    const details = document.createElement('p');
    details.slot = 'details';
    details.textContent = 'Attendees: Alec, Priya, Sam, Jordan';
    const retry = document.createElement('button');
    retry.slot = 'recovery';
    retry.textContent = 'Try again';
    el.append(headline, preview, details, retry);
    await el.updateComplete;

    for (const name of ['headline', 'preview', 'details', 'recovery']) {
      expect(el.shadowRoot?.querySelector(`slot[name="${name}"]`)).not.toBeNull();
    }
    expect(el.shadowRoot?.querySelector('button')).toBeNull();
    expect(retry.getRootNode()).toBe(document);
    expect(el.shadowRoot?.querySelector('.disclosure-summary')?.textContent).toContain('What will change?');
  });

  it('exposes the change details control only while the host supplies details', async () => {
    const el = await mount();
    const disclosure = el.shadowRoot?.querySelector('details');
    const slot = disclosure?.querySelector('slot');
    expect(disclosure?.hidden).toBe(true);
    const content = document.createElement('p');
    content.slot = 'details';
    content.textContent = 'The route board will show the tide advisory.';
    el.append(content);
    slot?.dispatchEvent(new Event('slotchange'));
    expect(disclosure?.hidden).toBe(false);
    content.remove();
    slot?.dispatchEvent(new Event('slotchange'));
    expect(disclosure?.hidden).toBe(true);
  });

  it('shows the pending footer only while host actions are available', async () => {
    const el = await mount();
    const footer = el.shadowRoot?.querySelector<HTMLElement>('.footer');
    const slot = footer?.querySelector('slot');
    expect(footer?.hidden).toBe(true);
    const action = document.createElement('button');
    action.slot = 'actions';
    el.append(action);
    slot?.dispatchEvent(new Event('slotchange'));
    expect(footer?.hidden).toBe(false);
    action.remove();
    slot?.dispatchEvent(new Event('slotchange'));
    expect(footer?.hidden).toBe(true);
  });

  it('hides the editable fields once the write finished or the decision was declined', async () => {
    const editable = await mount({ decision: 'approved', execution: 'executing' });
    expect(editable.shadowRoot?.querySelector('slot[name="fields"]')).not.toBeNull();

    const finished = await mount({ decision: 'approved', execution: 'succeeded' });
    expect(finished.shadowRoot?.querySelector('.fields')).toBeNull();

    const declined = await mount({ decision: 'declined' });
    expect(declined.shadowRoot?.querySelector('.fields')).toBeNull();
  });

  it('owns no consent control and emits no event; the host\'s controls stay light DOM', async () => {
    const el = await mount();
    const approve = document.createElement('button');
    approve.slot = 'actions';
    approve.textContent = 'Approve';
    el.append(approve);
    await el.updateComplete;

    expect(el.shadowRoot?.querySelector('slot[name="actions"]')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('button')).toBeNull();
    expect(approve.getRootNode()).toBe(document);
    // No event at all -- there is nothing on the catalog entry for a consent
    // phrase to hide inside. tools/guards/consent-boundary.test.ts asserts the
    // same rule catalog-wide; this is the local statement of what it protects.
    expect(Object.keys(DecisionCardEntry.events)).toEqual([]);
  });

  it('hides the actions row once a decision is made and shows the outcome instead, in the same word', async () => {
    const el = await mount();
    const approve = document.createElement('button');
    approve.slot = 'actions';
    approve.textContent = 'Approve';
    el.append(approve);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('slot[name="actions"]')).not.toBeNull();

    el.decision = 'approved';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('slot[name="actions"]')).toBeNull();
    // The action keeps its name through the whole flow: "Approve" -> "Approved".
    expect(el.shadowRoot?.querySelector('.decided')?.textContent).toBe('Approved');
    // The host's button is untouched -- still in ITS light DOM, merely unslotted.
    expect(approve.getRootNode()).toBe(document);
  });

  describe('execution, as its own machine', () => {
    it.each([
      ['executing', 'Running now'],
      ['succeeded', 'Finished'],
      ['failed', 'Did not finish'],
      ['retried', 'Started again after a failure'],
    ] as const)('says %s in words, not colour alone, without disturbing the decision', async (execution, words) => {
      const el = await mount({ decision: 'approved', execution });
      const region = el.shadowRoot?.querySelector('.execution');
      expect(region?.getAttribute('part')).toBe('execution');
      expect(region?.textContent).toContain(words);
      expect(el.shadowRoot?.querySelector('.root')?.getAttribute('data-execution')).toBe(execution);
      // The decision is a separate fact and is not overwritten by the run.
      expect(el.shadowRoot?.querySelector('.decided')?.textContent).toBe('Approved');
    });

    it('is absent while the decision is still pending', async () => {
      const el = await mount({ execution: 'idle' });
      expect(el.shadowRoot?.querySelector('.execution')).toBeNull();
    });

    it('never changes the set of framework-owned regions across a run that does not finish (reserved size)', async () => {
      // 'succeeded' deliberately retires the `fields` region (Blazor's
      // `ShowsEditableFields`: editing a written value makes no sense once
      // the write is done) -- a content-driven change tied to the OUTCOME,
      // not a reflow caused by the execution machine moving. What this test
      // guards is the machine itself: a run that is still going, or that
      // failed and can still be retried with edits, must not add or remove a
      // single framework-owned region as `execution` moves through it.
      const el = await mount({ decision: 'approved', execution: 'executing' });
      const partsAt = () =>
        [...(el.shadowRoot?.querySelectorAll('[part]') ?? [])]
          .map((node) => node.getAttribute('part'))
          .sort();

      const executing = partsAt();
      el.execution = 'failed';
      await el.updateComplete;
      const failed = partsAt();
      el.execution = 'retried';
      await el.updateComplete;
      const retried = partsAt();

      expect(failed).toEqual(executing);
      expect(retried).toEqual(executing);
    });
  });

  it('renders empty and error states for incomplete or invalid controlled data', async () => {
    const empty = await mount({ summary: '' });
    expect(empty.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    const badDecision = await mount({ decision: 'maybe' as DecisionCard['decision'] });
    expect(badDecision.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const badExecution = await mount({ execution: 'stuck' as DecisionCard['execution'] });
    expect(badExecution.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const badTone = await mount({ tone: 'urgent' as DecisionCard['tone'] });
    expect(badTone.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('retains known context without taking ownership of host controls during transient states', async () => {
    for (const state of ['loading', 'streaming', 'offline'] as const) {
      const el = await mount({ state });
      const control = document.createElement('button');
      control.slot = 'actions';
      control.textContent = 'Host control';
      el.append(control);
      await el.updateComplete;
      const notice = el.shadowRoot?.querySelector<HTMLElement>('.state-notice');
      expect(notice?.getAttribute('data-kind')).toBe(state);
      expect(notice?.hasAttribute('role')).toBe(false);
      expect(getComputedStyle(notice!).position).toBe('absolute');
      expect(notice?.textContent?.trim()).not.toBe('');
      expect(el.shadowRoot?.querySelector('.surface-live-region')?.getAttribute('role')).toBe('status');
      expect(el.shadowRoot?.querySelector('button')).toBeNull();
      expect(control.disabled).toBe(false);
    }
  });

  it('keeps the ready-state live region visually hidden', () => {
    expect(styles).toMatch(/\.state-notice\[hidden\]\s*\{[^}]*display:\s*none/);
  });

  it('localizes chrome and copy without replacing controlled request content', async () => {
    const el = await mount({ decision: 'approved', execution: 'executing' });
    setLocaleContext(el, { messages: ({ id }) => `translated:${id}` });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.summary')?.textContent).toContain('Weekly sync');
    expect(el.shadowRoot?.querySelector('.disclosure-summary')?.textContent).toBe(
      'translated:decisionCard.details.summary',
    );
    expect(el.shadowRoot?.querySelector('.execution-label')?.textContent).toBe(
      'translated:decisionCard.execution.label',
    );
    expect(el.shadowRoot?.querySelector('.execution-value')?.textContent).toBe(
      'translated:decisionCard.execution.executing',
    );
    expect(el.shadowRoot?.querySelector('.decided')?.textContent).toBe(
      'translated:decisionCard.decision.approved',
    );

    el.state = 'error';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.state-title')?.textContent).toBe(
      'translated:decisionCard.state.error.title',
    );
  });
});

describe('DecisionCard catalog entry', () => {
  it('declares every state and documented prop, and no event at all', () => {
    for (const state of REQUIRED_STATES) expect(DecisionCardEntry.states[state]).toBeDefined();
    for (const schema of Object.values(DecisionCardEntry.props.shape)) expect(schema.description).toBeTruthy();
    expect(DecisionCardEntry.events).toEqual({});
    expect(DecisionCardEntry.acceptsChildren).toBe(true);
  });

  it('keeps every new prop optional except the two the host must always set', () => {
    const before = { summary: 'Cancel the meeting', decision: 'pending', state: 'ready' };
    expect(() => DecisionCardEntry.props.parse(before)).not.toThrow();
  });

  it('declares every named slot the razor extraction needs', () => {
    expect((DecisionCardEntry.slots ?? []).map((slot) => slot.name).sort()).toEqual([
      'actions', 'details', 'fields', 'headline', 'notice', 'preview', 'recovery',
    ]);
  });

  it('keeps its adaptation parts explicit', () => {
    expect([...DecisionCardEntry.parts].sort()).toEqual([
      'actions', 'decided', 'disclosure', 'disclosure-summary', 'execution', 'execution-label',
      'execution-value', 'fields', 'footer', 'heading', 'headline', 'notice', 'preview', 'question',
      'recovery', 'root', 'state', 'state-action', 'state-glyph', 'status', 'summary',
    ]);
  });
});
