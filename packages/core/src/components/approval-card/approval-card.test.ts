import { beforeEach, describe, expect, it } from 'vitest';
import { REQUIRED_STATES } from '@ahling_dev/agent-ui-core';
import './approval-card.js';
import { ApprovalCardEntry, type ApprovalCard } from './approval-card.js';
import styles from './approval-card.css?inline';
import { setLocaleContext } from '../../localization.js';

async function mount(props: Partial<ApprovalCard> = {}): Promise<ApprovalCard> {
  const el = document.createElement('aui-approval-card') as ApprovalCard;
  Object.assign(el, {
    title: 'Deploy the release to production',
    description: 'Publish the reviewed release to the governed environment.',
    risk: 'high',
    effects: ['Replace the served application version', 'Notify deployment observers'],
    decision: 'pending',
    ...props,
  });
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('ApprovalCard element', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('renders a labelled consent checkpoint with risk and concrete effects', async () => {
    const el = await mount();
    const root = el.shadowRoot?.querySelector('section');
    expect(root?.getAttribute('aria-labelledby')).toBe('approval-title');
    expect(root?.getAttribute('aria-describedby')).toContain('consent-boundary');
    expect(root?.getAttribute('data-risk')).toBe('high');
    expect(el.shadowRoot?.querySelectorAll('.effects li')).toHaveLength(2);
    expect(el.shadowRoot?.textContent).toContain('does not approve, deny, or perform the operation');
  });

  it('projects supporting evidence through a host-owned named slot', async () => {
    const el = await mount();
    const evidence = document.createElement('pre');
    evidence.slot = 'evidence';
    evidence.textContent = 'Change plan 42';
    el.append(evidence);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('slot[name="evidence"]')).not.toBeNull();
    expect(evidence.getRootNode()).toBe(document);
  });

  it('owns no consent control or decision event and projects host controls as light DOM', async () => {
    const el = await mount();
    const approve = document.createElement('button');
    approve.slot = 'actions';
    approve.textContent = 'Approve in host';
    el.append(approve);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('slot[name="actions"]')).not.toBeNull();
    expect(el.shadowRoot?.querySelector('button')).toBeNull();
    expect(approve.getRootNode()).toBe(document);
    // Was `toEqual([])` while the entry declared no events at all. The card now
    // REPORTS four facts the host already set, so an empty list would only be
    // measuring that nobody has extended the entry -- not the property this
    // test is named for. What is asserted instead is the property itself: no
    // declared event carries a decision. `tools/guards/consent-boundary.test.ts`
    // enforces the same rule catalog-wide against its phrase list, and it is
    // the guard; this is the local statement of what that guard protects here.
    expect(Object.keys(ApprovalCardEntry.events).sort()).toEqual([
      'AutoApplied', 'ControlReturned', 'EditsProposed', 'QueueRecorded',
    ]);
    for (const event of Object.values(ApprovalCardEntry.events)) {
      expect(Object.keys(event.detail.shape)).not.toContain('decision');
      expect(Object.keys(event.detail.shape)).not.toContain('action');
    }
  });

  it.each(['approved', 'denied'] as const)('shows the completed host decision at %s', async (decision) => {
    const el = await mount({ decision });
    expect(el.shadowRoot?.querySelector('.root')?.getAttribute('data-decision')).toBe(decision);
    expect(el.shadowRoot?.querySelector('.decision')?.textContent).toContain(decision === 'approved' ? 'Approved' : 'Denied');
  });

  it('retains known context without taking ownership of host controls during transient states', async () => {
    for (const state of ['loading', 'streaming', 'offline'] as const) {
      const el = await mount({ state });
      const control = document.createElement('button');
      control.slot = 'actions';
      control.textContent = 'Host control';
      el.append(control);
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('.title')?.textContent).toContain('Deploy');
      const notice = el.shadowRoot?.querySelector<HTMLElement>('.state-notice');
      expect(notice?.getAttribute('data-kind')).toBe(state);
      // U-018 (#96): the notice is plain content; the polite channel is the
      // single announcement. Arrival status is also visible in the heading.
      expect(notice?.hasAttribute('role')).toBe(false);
      expect(getComputedStyle(notice!).position).toBe(state === 'offline' ? 'static' : 'absolute');
      expect(notice?.textContent?.trim()).not.toBe('');
      expect(el.shadowRoot?.querySelector('.surface-live-region')?.getAttribute('role')).toBe('status');
      expect(el.shadowRoot?.querySelector('.surface-live-region')?.textContent).toBe('');
      expect(el.shadowRoot?.querySelector('button')).toBeNull();
      expect(control.disabled).toBe(false);
    }
  });

  it('keeps one live region mounted across transient state changes', async () => {
    const el = await mount();
    const notice = el.shadowRoot?.querySelector<HTMLElement>('.state-notice');
    expect(notice?.hidden).toBe(true);

    el.state = 'offline';
    await el.updateComplete;

    expect(el.shadowRoot?.querySelector('.state-notice')).toBe(notice);
    expect(notice?.hidden).toBe(false);
    expect(notice?.getAttribute('data-kind')).toBe('offline');
    expect(notice?.textContent).toContain('Showing the last approval request received');
  });

  it('keeps the ready-state live region visually hidden', () => {
    expect(styles).toMatch(/\.state-notice\[hidden\]\s*\{[^}]*display:\s*none/);
  });

  it('renders empty and error states for incomplete or invalid controlled data', async () => {
    const empty = await mount({ title: '' });
    expect(empty.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('empty');
    const badRisk = await mount({ risk: 'extreme' as ApprovalCard['risk'] });
    expect(badRisk.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const badEffect = await mount({ effects: [''] });
    expect(badEffect.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    const badDecision = await mount({ decision: 'maybe' as ApprovalCard['decision'] });
    expect(badDecision.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
  });

  it('localizes consent chrome and state copy without replacing controlled request content', async () => {
    const el = await mount();
    setLocaleContext(el, { messages: ({ id }) => `translated:${id}` });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.title')?.textContent).toContain('Deploy the release');
    expect(el.shadowRoot?.querySelector('.effects li')?.textContent).toContain('Replace the served');
    expect(el.shadowRoot?.querySelector('.eyebrow')?.textContent).toBe('translated:approvalCard.eyebrow');
    expect(el.shadowRoot?.querySelector('.risk')?.textContent).toBe('translated:approvalCard.risk.high');
    expect(el.shadowRoot?.querySelector('.effects h3')?.textContent).toBe('translated:approvalCard.effects.heading');
    expect(el.shadowRoot?.querySelector('.boundary')?.textContent?.trim()).toBe(
      'translated:approvalCard.consentBoundary',
    );
    expect(el.shadowRoot?.querySelector('.decision')?.textContent).toBe(
      'translated:approvalCard.decision.pending',
    );

    el.state = 'error';
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('.state-title')?.textContent).toBe(
      'translated:approvalCard.state.error.title',
    );
    expect(el.shadowRoot?.querySelector('.state-action')?.textContent).toBe(
      'translated:approvalCard.state.error.action',
    );
  });
});

describe('ApprovalCard catalog entry', () => {
  it('declares every state and documented prop, but no consent event', () => {
    for (const state of REQUIRED_STATES) expect(ApprovalCardEntry.states[state]).toBeDefined();
    for (const schema of Object.values(ApprovalCardEntry.props.shape)) expect(schema.description).toBeTruthy();
    // Each declared event REPORTS a fact the host already set. None of them is
    // a decision, and none dispatches under a name a consumer could mistake
    // for one -- see the element test above for the same property asserted on
    // the detail shapes.
    expect(
      Object.values(ApprovalCardEntry.events).map((event) => event.browserName).sort(),
    ).toEqual([
      'aui-approval-auto-applied',
      'aui-approval-control-returned',
      'aui-approval-edits-proposed',
      'aui-approval-queued',
    ]);
    expect(ApprovalCardEntry.acceptsChildren).toBe(true);
  });

  it('keeps every new prop optional, so no existing payload becomes invalid', () => {
    // spec §5.2 rule 1, and the half `findBreakingChanges` cannot see: its
    // loop walks only props the PREVIOUS snapshot already had, so a new
    // required prop passes that guard and breaks every consumer anyway.
    const before = {
      title: 'Deploy the release to production',
      description: 'Publish the reviewed release.',
      risk: 'high',
      effects: ['Replace the served version'],
      decision: 'pending',
      state: 'ready',
    };
    expect(() => ApprovalCardEntry.props.parse(before)).not.toThrow();
  });

  it('keeps its adaptation parts explicit', () => {
    expect([...ApprovalCardEntry.parts].sort()).toEqual([
      'actions', 'boundary', 'decision', 'description', 'edits', 'effects',
      'evidence', 'execution', 'footer', 'handoff', 'heading', 'recovery',
      'risk', 'root', 'state', 'state-action', 'state-glyph', 'title',
    ]);
  });
});

/**
 * Round 3 ("human-in-the-loop beyond binary approve/reject") and round 6
 * ("approval queues and escalation chains"), asserted as behaviour.
 *
 * Every case below mounts the element the way a host would and reads what a
 * person would get. The consent boundary is asserted in most of them, not
 * once: the point of the round is that the card learned to do MORE while still
 * owning no control a person must press.
 */
describe('ApprovalCard human-in-the-loop extensions', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  /** Mounts with a listener already attached, so a first-update event is seen. */
  async function mountWatched(
    props: Partial<ApprovalCard>,
    events: readonly string[] = [],
  ): Promise<{ el: ApprovalCard; seen: CustomEvent[] }> {
    const el = document.createElement('aui-approval-card') as ApprovalCard;
    Object.assign(el, {
      title: 'Deploy the release to production',
      description: 'Publish the reviewed release to the governed environment.',
      risk: 'high',
      effects: ['Replace the served application version'],
      decision: 'pending',
      ...props,
    });
    const seen: CustomEvent[] = [];
    for (const name of events) el.addEventListener(name, (event) => seen.push(event as CustomEvent));
    document.body.append(el);
    await el.updateComplete;
    return { el, seen };
  }

  describe('approve with edits', () => {
    it('frames a host-projected edit form and never owns one', async () => {
      const { el } = await mountWatched({ editing: 'editable' });
      const form = document.createElement('form');
      form.slot = 'edits';
      form.innerHTML = '<input name="environment" value="production">';
      el.append(form);
      await el.updateComplete;

      expect(el.shadowRoot?.querySelector('.edits slot[name="edits"]')).not.toBeNull();
      expect(el.shadowRoot?.querySelector('input')).toBeNull();
      expect(el.shadowRoot?.querySelector('button')).toBeNull();
      expect(form.getRootNode()).toBe(document);
      expect(el.shadowRoot?.querySelector('.edits-note')?.textContent).toContain('The host still owns the decision');
    });

    it('carries the edited payload out so the host approval can carry it', async () => {
      const { el, seen } = await mountWatched(
        { editing: 'editable', checkpointId: 'ck-1' },
        ['aui-approval-edits-proposed'],
      );
      const form = document.createElement('form');
      form.slot = 'edits';
      form.innerHTML =
        '<input name="environment" value="production">' +
        '<input name="notify" type="checkbox" value="observers">';
      el.append(form);
      await el.updateComplete;

      const input = form.querySelector('input[name="environment"]') as HTMLInputElement;
      input.value = 'staging';
      input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));

      expect(seen).toHaveLength(1);
      expect(seen[0]?.detail).toEqual({
        checkpointId: 'ck-1',
        fields: [{ name: 'environment', value: 'staging' }],
      });
      expect(el.editedFields).toEqual([{ name: 'environment', value: 'staging' }]);

      const box = form.querySelector('input[name="notify"]') as HTMLInputElement;
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
      expect(seen[1]?.detail.fields).toEqual([
        { name: 'environment', value: 'staging' },
        { name: 'notify', value: 'observers' },
      ]);
    });

    it('stays silent while the proposal is locked, and ignores other slots', async () => {
      const { el, seen } = await mountWatched({ editing: 'locked' }, ['aui-approval-edits-proposed']);
      const form = document.createElement('form');
      form.slot = 'edits';
      form.innerHTML = '<input name="environment" value="production">';
      const stray = document.createElement('input');
      stray.slot = 'actions';
      stray.name = 'unrelated';
      el.append(form, stray);
      await el.updateComplete;

      (form.querySelector('input') as HTMLInputElement).dispatchEvent(
        new Event('input', { bubbles: true, composed: true }),
      );
      stray.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      expect(seen).toHaveLength(0);
      expect(el.shadowRoot?.querySelector('.edits')).toBeNull();
    });
  });

  describe('evidence pack', () => {
    it('condenses rationale and named facts behind one disclosure', async () => {
      const { el } = await mountWatched({
        rationale: 'The release passed every gate and is the reviewed candidate.',
        evidence: [
          { label: 'Files touched', value: '14' },
          { label: 'Reviewed by', value: 'Alec' },
        ],
      });
      const pack = el.shadowRoot?.querySelector('details.pack');
      expect(pack).not.toBeNull();
      expect(pack?.querySelector('summary')?.textContent).toContain('What will change?');
      expect(pack?.querySelector('.rationale')?.textContent).toContain('passed every gate');
      expect(pack?.querySelectorAll('.facts dt')).toHaveLength(2);
      expect(pack?.querySelectorAll('.facts dd')[1]?.textContent).toBe('Alec');
      // The pack lives INSIDE the existing evidence region, so a host that
      // already projects a aui-diff keeps one place to look.
      expect(el.shadowRoot?.querySelector('.evidence details.pack')).not.toBeNull();
      expect(el.shadowRoot?.querySelector('.evidence slot[name="evidence"]')).not.toBeNull();
    });

    it('renders nothing extra when the host supplied no condensed evidence', async () => {
      const { el } = await mountWatched({});
      expect(el.shadowRoot?.querySelector('details.pack')).toBeNull();
      expect(el.shadowRoot?.querySelector('slot[name="evidence"]')).not.toBeNull();
    });

    it('refuses a malformed evidence fact rather than rendering half of it', async () => {
      const { el } = await mountWatched({
        evidence: [{ label: '', value: 'nameless' }] as ApprovalCard['evidence'],
      });
      expect(el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    });
  });

  describe('execution, as its own machine', () => {
    it.each([
      ['executing', 'Running now'],
      ['succeeded', 'Finished'],
      ['failed', 'Did not finish'],
      ['retried', 'Started again after a failure'],
    ] as const)('says %s in words, not colour alone', async (execution, words) => {
      const { el } = await mountWatched({ execution, decision: 'approved' });
      const region = el.shadowRoot?.querySelector('.execution');
      expect(region?.getAttribute('part')).toBe('execution');
      expect(region?.textContent).toContain(words);
      expect(el.shadowRoot?.querySelector('.root')?.getAttribute('data-execution')).toBe(execution);
      // The decision is a separate fact and is not overwritten by the run.
      expect(el.shadowRoot?.querySelector('.decision')?.textContent).toContain('Approved');
    });

    it('is absent while nothing has run', async () => {
      const { el } = await mountWatched({ execution: 'idle' });
      expect(el.shadowRoot?.querySelector('.execution')).toBeNull();
      expect(el.shadowRoot?.querySelector('.recovery')).toBeNull();
    });

    it.each(['failed', 'retried'] as const)('offers a host-projected recovery control at %s', async (execution) => {
      const { el } = await mountWatched({ execution, decision: 'approved' });
      const retry = document.createElement('button');
      retry.slot = 'recovery';
      retry.textContent = 'Retry the deployment';
      el.append(retry);
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('.recovery slot[name="recovery"]')).not.toBeNull();
      expect(el.shadowRoot?.querySelector('button')).toBeNull();
      expect(retry.getRootNode()).toBe(document);
    });

    it('adds no second live region for the run (#96)', async () => {
      const { el } = await mountWatched({ execution: 'failed', decision: 'approved' });
      const roled = [...(el.shadowRoot?.querySelectorAll('[role="status"],[role="alert"],[aria-live]') ?? [])];
      expect(roled.map((node) => node.className)).toEqual([
        'surface-live-region surface-live-status',
        'surface-live-region surface-live-alert',
        'decision',
      ]);
      expect(el.shadowRoot?.querySelector('.execution')?.hasAttribute('role')).toBe(false);
      expect(el.shadowRoot?.querySelector('.execution')?.hasAttribute('aria-live')).toBe(false);
    });
  });

  describe('risk tiers and the review posture', () => {
    it('blocks inline for an irreversible operation, whatever the mode', async () => {
      for (const hitlMode of ['always-review', 'exception-only'] as const) {
        const { el, seen } = await mountWatched(
          { riskTier: 'irreversible', hitlMode, checkpointId: 'ck-irr' },
          ['aui-approval-queued', 'aui-approval-auto-applied'],
        );
        expect(el.posture).toBe('blocking');
        expect(el.shadowRoot?.querySelector('.root')?.getAttribute('data-posture')).toBe('blocking');
        expect(el.shadowRoot?.querySelector('.boundary')?.textContent).toContain(
          'does not approve, deny, or perform the operation',
        );
        expect(el.shadowRoot?.querySelector('slot[name="actions"]')).not.toBeNull();
        expect(seen).toHaveLength(0);
      }
    });

    it('queues a medium-tier checkpoint and reports it once for the backend to persist', async () => {
      const { el, seen } = await mountWatched(
        { riskTier: 'medium', hitlMode: 'exception-only', checkpointId: 'ck-queue' },
        ['aui-approval-queued'],
      );
      expect(el.posture).toBe('queued');
      expect(el.shadowRoot?.querySelector('.boundary')?.textContent).toContain('Queued for review');
      expect(el.shadowRoot?.querySelector('.root')?.getAttribute('data-risk-tier')).toBe('medium');
      expect(seen).toHaveLength(1);
      expect(seen[0]?.detail).toEqual({ checkpointId: 'ck-queue', riskTier: 'medium' });
      // Still a review: the host's own controls are still projected.
      expect(el.shadowRoot?.querySelector('slot[name="actions"]')).not.toBeNull();
    });

    it('rehydrates the same checkpoint when a decision arrives later, without re-queuing it', async () => {
      const { el, seen } = await mountWatched(
        {
          riskTier: 'medium',
          hitlMode: 'exception-only',
          checkpointId: 'ck-queue',
          rationale: 'Two fields change on one account.',
        },
        ['aui-approval-queued'],
      );
      expect(seen).toHaveLength(1);

      el.decision = 'approved';
      el.execution = 'succeeded';
      await el.updateComplete;

      expect(seen).toHaveLength(1);
      expect(el.shadowRoot?.querySelector('.decision')?.textContent).toContain('Approved');
      expect(el.shadowRoot?.querySelector('.rationale')?.textContent).toContain('Two fields change');

      // A genuinely different checkpoint in the same element is a new queue row.
      el.checkpointId = 'ck-queue-2';
      await el.updateComplete;
      expect(seen).toHaveLength(2);
      expect(seen[1]?.detail.checkpointId).toBe('ck-queue-2');
    });

    it('reports a reversible operation after the fact and offers the undo control', async () => {
      const { el, seen } = await mountWatched(
        {
          riskTier: 'reversible',
          hitlMode: 'exception-only',
          checkpointId: 'ck-auto',
          decision: 'approved',
          execution: 'succeeded',
        },
        ['aui-approval-auto-applied'],
      );
      expect(el.posture).toBe('auto');
      expect(el.shadowRoot?.querySelector('.boundary')?.textContent).toContain('Applied without waiting');
      expect(seen).toHaveLength(1);
      expect(seen[0]?.detail).toEqual({ checkpointId: 'ck-auto', riskTier: 'reversible' });

      const undo = document.createElement('button');
      undo.slot = 'recovery';
      undo.textContent = 'Undo this change';
      el.append(undo);
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('.recovery slot[name="recovery"]')).not.toBeNull();
      expect(el.shadowRoot?.querySelector('button')).toBeNull();
    });

    it('lets an escalation reason pull any tier back to a blocking review', async () => {
      const { el, seen } = await mountWatched(
        {
          riskTier: 'reversible',
          hitlMode: 'exception-only',
          reviewReason: 'The account is outside the agreed scope.',
          checkpointId: 'ck-esc',
        },
        ['aui-approval-auto-applied', 'aui-approval-queued'],
      );
      expect(el.posture).toBe('blocking');
      expect(seen).toHaveLength(0);
      expect(el.shadowRoot?.querySelector('.review-reason-text')?.textContent).toContain('outside the agreed scope');
      expect(el.shadowRoot?.querySelector('.boundary')?.textContent).toContain('does not approve');
    });

    it('always-review overrides the cheaper tiers', async () => {
      for (const riskTier of ['medium', 'reversible'] as const) {
        const { el, seen } = await mountWatched(
          { riskTier, hitlMode: 'always-review', checkpointId: `ck-${riskTier}` },
          ['aui-approval-queued', 'aui-approval-auto-applied'],
        );
        expect(el.posture).toBe('blocking');
        expect(seen).toHaveLength(0);
      }
    });

    it('refuses an unknown tier or mode rather than guessing a posture', async () => {
      const badTier = await mountWatched({ riskTier: 'catastrophic' as ApprovalCard['riskTier'] });
      expect(badTier.el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
      const badMode = await mountWatched({ hitlMode: 'sometimes' as ApprovalCard['hitlMode'] });
      expect(badMode.el.shadowRoot?.querySelector('.state')?.getAttribute('data-kind')).toBe('error');
    });
  });

  describe('return of control', () => {
    it('hands off once and stops waiting inline', async () => {
      const { el, seen } = await mountWatched(
        { checkpointId: 'ck-roc', reviewReason: 'Needs the account owner.' },
        ['aui-approval-control-returned'],
      );
      const approve = document.createElement('button');
      approve.slot = 'actions';
      approve.textContent = 'Approve in host';
      el.append(approve);
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector('slot[name="actions"]')).not.toBeNull();
      expect(seen).toHaveLength(0);

      el.handoff = 'returned';
      await el.updateComplete;

      expect(seen).toHaveLength(1);
      expect(seen[0]?.detail).toEqual({ checkpointId: 'ck-roc', reason: 'Needs the account owner.' });
      expect(el.shadowRoot?.querySelector('.handoff')?.textContent).toContain('Control returned to the host');
      expect(el.shadowRoot?.querySelector('slot[name="actions"]')).toBeNull();
      // The host's control is still in ITS light DOM, merely unslotted.
      expect(approve.getRootNode()).toBe(document);

      el.decision = 'approved';
      await el.updateComplete;
      expect(seen).toHaveLength(1);
    });
  });

  describe('the boundary the whole round is measured against', () => {
    it('keeps every added affordance out of the shadow root and the description intact', async () => {
      const { el } = await mountWatched({
        riskTier: 'medium',
        hitlMode: 'exception-only',
        editing: 'editable',
        execution: 'failed',
        rationale: 'One account, two fields.',
        evidence: [{ label: 'Scope', value: 'One account' }],
        checkpointId: 'ck-all',
      });
      expect(el.shadowRoot?.querySelectorAll('button, input, select, textarea')).toHaveLength(0);
      for (const name of ['evidence', 'edits', 'recovery', 'actions']) {
        expect(el.shadowRoot?.querySelector(`slot[name="${name}"]`)).not.toBeNull();
      }
      const root = el.shadowRoot?.querySelector('.root');
      expect(root?.getAttribute('aria-describedby')).toContain('consent-boundary');
      expect(root?.getAttribute('data-risk-tier')).toBe('medium');
      expect(root?.getAttribute('data-posture')).toBe('queued');
      expect(root?.getAttribute('data-execution')).toBe('failed');
    });
  });
});

describe('ApprovalCard state design', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('draws the eyebrow row over the title while loading', async () => {
    const el = await mount({ state: 'loading' });
    const skeleton = el.shadowRoot?.querySelector('.state-skeleton');
    expect(skeleton?.querySelectorAll('.sk-row > .sk-line')).toHaveLength(2);
    expect(skeleton?.textContent?.trim()).toBe('');
  });

  it('keeps the request on screen with the live indicator while streaming', async () => {
    const el = await mount({ state: 'streaming' });
    expect(el.shadowRoot?.querySelector('.title')?.textContent).toContain('Deploy the release');
    expect(el.shadowRoot?.querySelector('.state-notice .state-dots')).not.toBeNull();
  });

  it('marks the request stale under offline', async () => {
    const el = await mount({ state: 'offline' });
    expect(el.shadowRoot?.querySelector('.title')?.textContent).toContain('Deploy the release');
    expect(el.shadowRoot?.querySelector('.state-notice .state-stale:not([hidden])')).not.toBeNull();
  });

  it.each(['empty', 'error'] as const)('gives the %s state its own glyph', async (state) => {
    const el = await mount({ title: '', description: '', state });
    expect(el.shadowRoot?.querySelector('[part~="state-glyph"]')).not.toBeNull();
  });
});
