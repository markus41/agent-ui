import { describe, expect, it } from 'vitest';
import { createAgentRunStore, type AgentRunViewModel } from '@ahling_dev/agent-ui-ag-ui';
import { BUILTIN_RUN } from './builtin.js';
import { createReplaySession } from './replay.js';

/**
 * Audit C item 5, as an assertion rather than a claim.
 *
 * The finding was that the docs playground "fully unmounts and remounts the
 * whole example subtree on every control change" and so "will not scale to the
 * roadmap's latency/failure-simulation or AG-UI replay-scrubbing without an
 * incremental-update path". These tests pin the three properties that path
 * needs: replaying forward is the production dispatch, seeking anywhere already
 * visited costs ONE notification regardless of distance, and an injected event
 * is visibly not part of the recording.
 *
 * Proven red first (transcript in the PR): making `stepBack` re-dispatch from
 * zero instead of restoring the ladder fails "seeking backwards costs one
 * notification, whatever the distance" with 24 notifications instead of 1.
 */

function notifications(session: ReturnType<typeof createReplaySession>): {
  readonly count: () => number;
  readonly reset: () => void;
} {
  let count = 0;
  session.store.subscribe(() => (count += 1));
  return { count: () => count, reset: () => (count = 0) };
}

describe('replaying forward is the production path', () => {
  it('lands on exactly what dispatchMany produces for the same events', () => {
    const session = createReplaySession(BUILTIN_RUN);
    session.seek(BUILTIN_RUN.length);

    const reference = createAgentRunStore();
    reference.dispatchMany(BUILTIN_RUN);

    const replayed: AgentRunViewModel = session.snapshot();
    expect(replayed.status).toBe(reference.getSnapshot().status);
    expect(replayed.eventCount).toBe(reference.getSnapshot().eventCount);
    expect(replayed.toolCalls.map((call) => call.status)).toEqual(
      reference.getSnapshot().toolCalls.map((call) => call.status),
    );
    expect(replayed.messages.length).toBe(reference.getSnapshot().messages.length);
  });

  it('reports its position against the recording', () => {
    const session = createReplaySession(BUILTIN_RUN);
    expect(session.index()).toBe(0);
    expect(session.length()).toBe(BUILTIN_RUN.length);
    session.stepForward();
    expect(session.index()).toBe(1);
  });
});

describe('scrubbing backwards restores a kept snapshot', () => {
  it('seeking backwards costs one notification, whatever the distance', () => {
    const session = createReplaySession(BUILTIN_RUN);
    session.seek(BUILTIN_RUN.length);
    const counter = notifications(session);

    counter.reset();
    session.seek(0);
    // One `reset`, one notification. A re-dispatch from zero would be one per
    // event, and every bound element would render every intermediate state on
    // the way — the remount cost this design exists to avoid.
    expect(counter.count()).toBe(1);
    expect(session.index()).toBe(0);
  });

  it('returns to the exact snapshot that position produced', () => {
    const session = createReplaySession(BUILTIN_RUN);
    session.seek(6);
    const atSix = session.snapshot();
    session.seek(BUILTIN_RUN.length);
    session.seek(6);
    // Object identity, not deep equality: the ladder handed back the same
    // snapshot rather than computing an equal one.
    expect(session.snapshot()).toBe(atSix);
  });

  it('replays forward over ground it has already covered without re-dispatching', () => {
    const session = createReplaySession(BUILTIN_RUN);
    session.seek(BUILTIN_RUN.length);
    const atEnd = session.snapshot();
    session.seek(0);
    session.seek(BUILTIN_RUN.length);
    expect(session.snapshot()).toBe(atEnd);
  });

  it('stepping back one costs one notification, not one per event replayed', () => {
    const session = createReplaySession(BUILTIN_RUN);
    session.seek(BUILTIN_RUN.length);
    const counter = notifications(session);
    counter.reset();
    session.stepBack();
    // The `seek` case above covers the jump; this covers the single step, which
    // is the one a person actually holds down. Written after the red-first pass
    // showed a `stepBack` rewritten as reset-and-replay stayed green: `seek`
    // does not route through `stepBack`, so a test over `seek` alone proves
    // nothing about it.
    expect(counter.count()).toBe(1);
    expect(session.index()).toBe(BUILTIN_RUN.length - 1);
  });

  it('stepping back from the start is a no-op, not an underflow', () => {
    const session = createReplaySession(BUILTIN_RUN);
    expect(session.stepBack()).toBe(false);
    expect(session.index()).toBe(0);
  });
});

describe('injection is real, and is visibly not part of the recording', () => {
  it('a malformed frame is refused by the real parser and recorded as a validation issue', () => {
    const session = createReplaySession(BUILTIN_RUN);
    session.seek(4);
    const before = session.snapshot().validationIssues.length;
    session.injectMalformedFrame();
    expect(session.snapshot().validationIssues.length).toBeGreaterThan(before);
    expect(session.snapshot().rejectedEventCount).toBeGreaterThan(0);
    expect(session.divergedFromRecording()).toBe(true);
  });

  it('a transport failure reaches the surface state the projections derive, not a forced one', () => {
    const session = createReplaySession(BUILTIN_RUN);
    session.seek(4);
    session.injectTransportFailure();
    expect(session.snapshot().error?.source).toBe('transport');
    expect(session.divergedFromRecording()).toBe(true);
  });

  it('the next seek returns to the recording and clears the divergence', () => {
    const session = createReplaySession(BUILTIN_RUN);
    session.seek(4);
    const atFour = session.snapshot();
    session.injectMalformedFrame();
    session.seek(4);
    expect(session.divergedFromRecording()).toBe(false);
    expect(session.snapshot()).toBe(atFour);
  });

  it('a step back off an injected state returns to the recording rather than to the step before', () => {
    const session = createReplaySession(BUILTIN_RUN);
    session.seek(4);
    session.injectTransportFailure();
    session.stepBack();
    expect(session.index()).toBe(4);
    expect(session.snapshot().error).toBeUndefined();
  });
});

describe('reprojecting is how a stage change reaches the bindings', () => {
  it('notifies once with the same snapshot, so a binding assigns only what changed', () => {
    const session = createReplaySession(BUILTIN_RUN);
    session.seek(3);
    const counter = notifications(session);
    const before = session.snapshot();
    counter.reset();
    session.reproject();
    expect(counter.count()).toBe(1);
    expect(session.snapshot()).toBe(before);
  });
});

describe('loading a different recording', () => {
  it('resets the position and the ladder', () => {
    const session = createReplaySession(BUILTIN_RUN);
    session.seek(BUILTIN_RUN.length);
    session.load([{ type: 'RUN_STARTED', threadId: 't', runId: 'r' }]);
    expect(session.index()).toBe(0);
    expect(session.length()).toBe(1);
    expect(session.snapshot().eventCount).toBe(0);
  });
});
