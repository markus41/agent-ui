/**
 * The AG-UI tab: a recorded run replayed through the real store and the real
 * projections, with a scrubber (audit C item 2).
 *
 * "Same host-owned-boundary code path as production, not a mock" is the
 * requirement, and it is met literally: `createAgentRunStore`, `dispatch`,
 * `toTranscriptEntries` / `toToolCallCardProps` / `toReasoningPanelProps` /
 * `toTaskListItems`, `toSurfaceState`, and `bindAgentRun` onto the shipped
 * elements. Nothing in this file reimplements a reducer, a projection or a
 * state rule; where it looks like it might, it is calling the library.
 *
 * Incremental update (audit C item 5) lives in `replay.ts`. What this file owes
 * that design is discipline: every element below is created ONCE, and the only
 * structural change during a replay is a tool-call card appearing for a tool
 * call the run had not started yet — reconciled by id, not by rebuilding the
 * list. `replaceChildren` appears nowhere on the example subtree.
 *
 * ### Real slot content (audit C item 2)
 *
 * ApprovalCard projects its consent controls into an `actions` slot and, by
 * design, "emits no decision event": the host owns the decision. So the dojo
 * puts REAL Approve and Decline buttons in that slot and wires them to the
 * decision path AG-UI actually documents — a `STATE_DELTA` writing the approval
 * marker under `APPROVAL_STATE_KEY`, exactly as `fixtures/ag-ui/approval-snapshot-then-delta.json`
 * does. Pressing Approve here moves a real snapshot through a real selector and
 * changes what the tool-call card shows. That is the pattern the audit found
 * unexercisable behind one hardcoded `Sample surface content` placeholder.
 */
import { APPROVAL_STATE_KEY, selectPendingApprovals } from '@ahling_dev/agent-ui-ag-ui';
import {
  activeTaskId,
  bindAgentRun,
  toReasoningPanelProps,
  toSurfaceState,
  toTaskListItems,
  toToolCallCardProps,
  toTranscriptEntries,
  type AgentRunUnsubscribe,
  type AgentRunViewModel,
} from '@ahling_dev/agent-ui-ag-ui';
import { BUILTIN_RUN } from './builtin.js';
import { EventLog, button, el, logEvents, safeJson, setText, surface } from './dom.js';
import type { FixtureExportInput } from './fixture-export.js';
import { stateBlock } from './honest-state.js';
import { createReplaySession } from './replay.js';
import { DOJO_STATE_COPY } from './states.js';
import { delay, heldState, isHeld } from './simulation.js';
import type { DojoHost, DojoTab } from './tab.js';
import type { DojoShareState } from './share.js';

const BUILTIN_ID = 'built-in-refund-run';

/** The terminal-state summary an exported fixture carries, captured from the store. */
function terminalState(snapshot: AgentRunViewModel): Record<string, unknown> {
  return {
    status: snapshot.status,
    toolCallStatuses: snapshot.toolCalls.map((toolCall) => toolCall.status),
    validationIssueCount: snapshot.validationIssues.length,
    rejectedEventCount: snapshot.rejectedEventCount,
    ...(snapshot.error === undefined ? {} : { error: snapshot.error }),
  };
}

export function createAgUiTab(host: DojoHost): DojoTab {
  const session = createReplaySession(BUILTIN_RUN);
  const log = new EventLog();
  const block = stateBlock(DOJO_STATE_COPY.agUi);

  let sourceId = BUILTIN_ID;
  let sourceLabel = 'Built-in run: refund with approval';
  let events: readonly unknown[] = BUILTIN_RUN;
  let playToken: AbortController | undefined;

  // --- the example subtree: created once, never rebuilt -------------------
  const transcript = surface('aui-transcript');
  const reasoning = surface('aui-reasoning-panel');
  const tasks = surface('aui-task-list');
  const approval = surface('aui-approval-card');
  const toolCalls = el('div', { className: 'tool-calls' });
  const approvalHost = el('div', { className: 'approval-host', attrs: { hidden: '' } });

  const stageRoot = el('div', {
    className: 'stage',
    children: [
      el('div', { className: 'stage-column', children: [transcript, reasoning, tasks] }),
      el('div', { className: 'stage-column', children: [approvalHost, toolCalls] }),
    ],
  });

  // --- approval controls, in LIGHT DOM, in the card's own actions slot ----
  const decide = (toolCallId: string, status: 'approved' | 'rejected'): void => {
    // The documented controlled-mode path: the host writes the decision into
    // shared run state and the selectors read it back. No side channel, and no
    // event invented for the dojo. It goes in as an OFF-RECORDING dispatch
    // because that is what it is — a decision made here, not one the recording
    // holds — so the surface says the store is ahead of the replay rather than
    // presenting a decision as something that was replayed.
    session.dispatchOutOfBand({
      type: 'STATE_DELTA',
      delta: [
        { op: 'replace', path: `/${APPROVAL_STATE_KEY}/${toolCallId}/status`, value: status },
        { op: 'add', path: `/${APPROVAL_STATE_KEY}/${toolCallId}/decidedBy`, value: 'the person at the dojo' },
      ],
    });
    log.record('dojo:approval-decided', { toolCallId, status });
    render();
  };

  let pendingToolCallId = '';
  const approveButton = button('Approve', () => decide(pendingToolCallId, 'approved'), {
    className: 'action action-primary',
    attrs: { slot: 'actions' },
  });
  const declineButton = button('Decline', () => decide(pendingToolCallId, 'rejected'), {
    className: 'action',
    attrs: { slot: 'actions' },
  });
  approval.append(approveButton, declineButton);
  approvalHost.append(approval);

  // --- bindings: one per surface, applied only when a prop actually changes.
  // They live for the page's lifetime: the tab is never unmounted, which is the
  // whole point. Their count is reported in the diagnostics drawer so the
  // "created once" claim is visible rather than asserted.
  const surfaceBindings: AgentRunUnsubscribe[] = [
    bindAgentRun(session.store, transcript, (snapshot) => ({
      label: 'Replayed conversation',
      entries: toTranscriptEntries(snapshot),
      state: heldState(toSurfaceState(snapshot, 'transcript'), host.simulation().hold),
    })),
    bindAgentRun(session.store, reasoning, (snapshot) => ({
      ...toReasoningPanelProps(snapshot),
      state: heldState(toSurfaceState(snapshot, 'reasoning'), host.simulation().hold),
    })),
    bindAgentRun(session.store, tasks, (snapshot) => {
      const items = toTaskListItems(snapshot);
      return {
        label: 'Plan',
        tasks: items,
        current: activeTaskId(items),
        state: heldState(toSurfaceState(snapshot, 'tasks'), host.simulation().hold),
      };
    }),
  ];

  /**
   * Tool-call cards, reconciled by id.
   *
   * A card is created the first time its tool call appears and bound once; every
   * later snapshot reaches it through that binding. This is the one place the
   * subtree's SHAPE can change during a replay, and it changes by one node.
   */
  const cards = new Map<string, { readonly element: HTMLElement; readonly unbind: AgentRunUnsubscribe }>();
  const reconcileCards = (snapshot: AgentRunViewModel): void => {
    const live = new Set(snapshot.toolCalls.map((toolCall) => toolCall.id));
    for (const [id, card] of cards) {
      if (live.has(id)) continue;
      card.unbind();
      card.element.remove();
      cards.delete(id);
    }
    for (const toolCall of snapshot.toolCalls) {
      if (cards.has(toolCall.id)) continue;
      const element = surface('aui-tool-call-card');
      element.defaultExpanded = true;
      element.showPayloads = true;
      toolCalls.append(element);
      const unbind = bindAgentRun(session.store, element, (current) => ({
        ...toToolCallCardProps(current, toolCall.id),
        state: heldState(toSurfaceState(current, 'toolCalls'), host.simulation().hold),
      }));
      logEvents(element, ['aui-tool-call-action'], log);
      cards.set(toolCall.id, { element, unbind });
    }
  };

  // --- the scrubber ------------------------------------------------------
  const position = el('input', { className: 'scrubber' });
  position.type = 'range';
  position.min = '0';
  position.step = '1';
  position.setAttribute('aria-label', 'Replay position');
  position.addEventListener('input', () => {
    stopPlaying();
    session.seek(Number(position.value));
    render();
  });

  const readout = el('span', { className: 'scrubber-readout' });
  const divergence = el('p', { className: 'note', attrs: { hidden: '' } });

  const playButton = button('Play', () => (playToken === undefined ? play() : stopPlaying()), {
    className: 'action action-primary',
  });

  function stopPlaying(): void {
    playToken?.abort();
    playToken = undefined;
    setText(playButton, 'Play');
  }

  async function play(): Promise<void> {
    const token = new AbortController();
    playToken = token;
    setText(playButton, 'Pause');
    if (session.index() >= session.length()) {
      session.seek(0);
      render();
    }
    while (!token.signal.aborted && session.index() < session.length()) {
      if (!(await delay(host.simulation().delayMs, token.signal))) break;
      if (token.signal.aborted) break;
      session.stepForward();
      render();
    }
    if (playToken === token) stopPlaying();
  }

  const controls = el('div', {
    className: 'scrubber-bar',
    children: [
      playButton,
      button('Step back', () => {
        stopPlaying();
        session.stepBack();
        render();
      }),
      button('Step', () => {
        stopPlaying();
        session.stepForward();
        render();
      }),
      button('Restart', () => {
        stopPlaying();
        session.seek(0);
        render();
      }),
      position,
      readout,
    ],
  });

  const injectors = el('div', {
    className: 'inject-bar',
    children: [
      el('span', { className: 'control-label', text: 'Inject (real, not held):' }),
      button('Malformed event', () => {
        stopPlaying();
        session.injectMalformedFrame();
        log.record('dojo:injected', { kind: 'malformed-frame' });
        render();
      }),
      button('Transport failure', () => {
        stopPlaying();
        session.injectTransportFailure();
        log.record('dojo:injected', { kind: 'transport-failure' });
        render();
      }),
    ],
  });

  const sourceSelect = el('select', { className: 'control-input' });
  sourceSelect.setAttribute('aria-label', 'Recorded run');
  sourceSelect.addEventListener('change', () => void loadSource(sourceSelect.value));

  const diagnostics = el('pre', { className: 'diagnostics' });

  const root = el('section', {
    className: 'panel',
    attrs: { id: 'panel-ag-ui', role: 'tabpanel', 'aria-labelledby': 'tab-ag-ui' },
    children: [
      el('header', {
        className: 'panel-head',
        children: [
          el('h2', { className: 'panel-title', text: 'AG-UI replay' }),
          el('p', {
            className: 'panel-lede',
            text:
              'Events are dispatched into a real createAgentRunStore and rendered through the real ' +
              'projections. Stepping back restores a kept snapshot rather than remounting anything.',
          }),
          el('label', {
            className: 'control',
            children: [el('span', { className: 'control-label', text: 'Recorded run' }), sourceSelect],
          }),
        ],
      }),
      controls,
      divergence,
      block.root,
      stageRoot,
      injectors,
      el('details', {
        className: 'drawer',
        children: [
          el('summary', { text: 'Store diagnostics and event log' }),
          diagnostics,
          log.list,
        ],
      }),
    ],
  });

  // --- rendering: state, readout, structure. Never a remount. ------------
  function render(): void {
    const snapshot = session.snapshot();
    reconcileCards(snapshot);

    position.max = String(session.length());
    position.value = String(session.index());
    setText(readout, `${session.index()} / ${session.length()} events`);

    divergence.hidden = !session.divergedFromRecording();
    setText(
      divergence,
      'An event dispatched from this page — an injected fault, or a decision you made — has put the ' +
        'store ahead of the recording. The next step or seek returns to the recording and discards it.',
    );

    const pending = selectPendingApprovals(snapshot);
    const first = pending[0];
    approvalHost.hidden = first === undefined;
    if (first !== undefined) {
      pendingToolCallId = first.toolCallId;
      approval.title = `Run ${first.toolName ?? 'this tool call'}`;
      approval.description =
        'The run is waiting on a decision. These buttons are host-owned light DOM in the card' +
        "'s actions slot; pressing one writes a real STATE_DELTA into the run state.";
      approval.risk = 'moderate';
      approval.effects = [`Lets ${first.toolName ?? 'the tool call'} proceed`];
      approval.decision = 'pending';
      approval.state = heldState('ready', host.simulation().hold);
    }

    const held = isHeld(host.simulation());
    const projected = toSurfaceState(snapshot, 'transcript');
    if (session.length() === 0) block.show('empty');
    else if (held) block.hide();
    else if (projected === 'offline' || projected === 'error') {
      block.show(projected, {
        reasons: [
          ...(snapshot.error === undefined ? [] : [`${snapshot.error.source}: ${snapshot.error.message}`]),
          ...snapshot.validationIssues.map((issue) => `${issue.code}: ${issue.message}`),
        ],
        onAction: () => {
          session.seek(session.index());
          render();
        },
      });
    } else block.hide();

    diagnostics.textContent = safeJson(
      {
        ...terminalState(snapshot),
        bindings: { surfaces: surfaceBindings.length, toolCallCards: cards.size },
      },
      2,
    );
    host.stateChanged();
  }

  async function loadSource(id: string): Promise<void> {
    stopPlaying();
    sourceId = id;
    if (id === BUILTIN_ID) {
      sourceLabel = 'Built-in run: refund with approval';
      events = BUILTIN_RUN;
      session.load(events);
      render();
      return;
    }
    const index = host.scenarios();
    const scenario =
      index.kind === 'published' ? index.scenarios.find((entry) => entry.id === id) : undefined;
    const file = scenario?.files[0];
    if (scenario === undefined || file === undefined) {
      block.show('error', { reasons: [`No file is published for scenario "${id}".`] });
      return;
    }
    sourceLabel = scenario.label;
    block.show('loading');
    try {
      const response = await fetch(host.scenarioFileUrl(file));
      if (!response.ok) throw new Error(`the fixture responded ${response.status}`);
      const document_ = (await response.json()) as { readonly events?: unknown };
      events = Array.isArray(document_.events) ? document_.events : [];
      session.load(events);
      render();
    } catch (error) {
      block.show('error', { reasons: [`${file}: ${String(error)}`] });
    }
  }

  function refreshSources(): void {
    const index = host.scenarios();
    const published =
      index.kind === 'published' ? index.scenarios.filter((entry) => entry.category === 'ag-ui') : [];
    const options = [
      { value: BUILTIN_ID, label: 'Built-in run: refund with approval' },
      ...published.map((entry) => ({ value: entry.id, label: `${entry.label} (published)` })),
    ];
    sourceSelect.replaceChildren(
      ...options.map((option) => {
        const node = el('option', { text: option.label });
        node.value = option.value;
        return node;
      }),
    );
    sourceSelect.value = sourceId;
  }

  logEvents(reasoning, ['aui-reasoning-panel-toggled'], log);
  refreshSources();
  render();

  return {
    id: 'ag-ui',
    label: 'AG-UI',
    root,
    stageRoot,
    refresh() {
      refreshSources();
      // One notification; every binding re-projects with the new hold and
      // assigns only the props that changed. No element is replaced.
      session.reproject();
      render();
    },
    share: () => ({ scenarioId: sourceId }),
    restore(state: DojoShareState) {
      if (state.scenarioId !== undefined && state.scenarioId !== sourceId) {
        void loadSource(state.scenarioId);
      }
    },
    capture(capturedAt): FixtureExportInput {
      return {
        id: sourceId,
        label: sourceLabel,
        description: `Captured at event ${session.index()} of ${session.length()}.`,
        category: 'ag-ui',
        payload: events.slice(0, session.index()),
        terminalState: terminalState(session.snapshot()),
        expectsFailure: session.snapshot().status === 'error',
        stage: host.stage(),
        simulation: host.simulation(),
        capturedAt,
        producedBy: host.producedBy,
      };
    },
  };
}
