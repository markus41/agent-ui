import { describe, expect, it } from 'vitest';
import {
  createAgentRunViewModel,
  recordAgUiTransportFailure,
  reduceAgUiEvents,
  type AgentRunViewModel,
} from './reducer.js';
import { consumeAgUiEvents, createAgentRunStore } from './store.js';
import { toSurfaceState } from './projections.js';

/**
 * A transport failure raised before `RUN_STARTED` (issue #182).
 *
 * The reducer used to open with `if (model.status !== 'running') return model`,
 * so a source that threw before any event returned an untouched `idle`
 * snapshot: no `error`, no `transportError`, `status` still `idle`. A backend
 * that was down was indistinguishable from one that connected and sent
 * nothing, and the thrown error was swallowed rather than reaching the caller.
 *
 * The guard is now on the run's outcome instead. These tests fix both halves of
 * that: what a pre-run failure must now record, and what the three terminal
 * states must still refuse — the second half is what stops the new guard being
 * read as an oversight and "simplified" back.
 */

const RUN = { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' } as const;

function completedRun(): AgentRunViewModel {
  return reduceAgUiEvents(createAgentRunViewModel(), [
    RUN,
    { type: 'RUN_FINISHED', threadId: 'thread', runId: 'run', outcome: { type: 'success' } },
  ]);
}

function interruptedRun(): AgentRunViewModel {
  return reduceAgUiEvents(createAgentRunViewModel(), [
    RUN,
    { type: 'TOOL_CALL_START', toolCallId: 'call-1', toolCallName: 'issue_refund' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 'call-1', delta: '{"amount":40}' },
    { type: 'TOOL_CALL_END', toolCallId: 'call-1' },
    {
      type: 'RUN_FINISHED',
      threadId: 'thread',
      runId: 'run',
      outcome: {
        type: 'interrupt',
        interrupts: [
          { id: 'int-1', toolCallId: 'call-1', reason: 'Refunds over 25 need a person.' },
        ],
      },
    },
  ]);
}

describe('a transport failure before the run starts is not silence', () => {
  it('ends an idle run at error carrying the transport reason', () => {
    const failed = recordAgUiTransportFailure(createAgentRunViewModel(), 'Internal Server Error');
    expect(failed.status).toBe('error');
    expect(failed.error).toEqual({
      message: 'Internal Server Error',
      code: 'AG_UI_TRANSPORT_ERROR',
      source: 'transport',
    });
  });

  it('reaches every surface as one of the five designed states', () => {
    const failed = recordAgUiTransportFailure(createAgentRunViewModel(), 'Backend is down');
    // `offline` rather than `error`: toSurfaceState reads a transport source
    // first, before any content check, so an empty run does not resolve to
    // `empty` and hide the failure. This is the assertion that proves the fix
    // reaches a reader rather than merely reaching the view model.
    for (const surface of ['transcript', 'toolCalls', 'reasoning', 'tasks'] as const) {
      expect(toSurfaceState(failed, surface)).toBe('offline');
    }
  });

  it('records nothing else on the way: no issues, no rejected events', () => {
    // `finalizeStreams` runs over a snapshot with no active streams. If any of
    // the three finalizers logged an `invalid-sequence` for nothing, a pre-run
    // failure would arrive with a polluted diagnostic trail.
    const failed = recordAgUiTransportFailure(createAgentRunViewModel(), 'Backend is down');
    expect(failed.validationIssues).toEqual([]);
    expect(failed.rejectedEventCount).toBe(0);
    expect(failed.eventCount).toBe(0);
    expect(failed.messages).toEqual([]);
  });

  it('still leaves a clean, empty stream as idle', () => {
    // The distinction the fix exists to restore: down is not the same as quiet.
    expect(createAgentRunViewModel().status).toBe('idle');
    expect(toSurfaceState(createAgentRunViewModel(), 'transcript')).toBe('empty');
  });
});

describe('a run that reached an outcome refuses a late transport failure', () => {
  it('leaves a completed run completed', () => {
    const completed = completedRun();
    expect(recordAgUiTransportFailure(completed, 'socket closed')).toBe(completed);
  });

  it('leaves an interrupted run interrupted, with its interrupts intact', () => {
    // The one that would do real damage. This function sets `status: 'error'`,
    // so recording here would render a run that finished by asking a person for
    // input as one that failed, while `interrupts` survived to be read by a
    // surface no longer in the state that reads it.
    const interrupted = interruptedRun();
    expect(interrupted.status).toBe('interrupted');
    expect(recordAgUiTransportFailure(interrupted, 'socket closed')).toBe(interrupted);
    expect(interrupted.interrupts).toHaveLength(1);
  });

  it('keeps the first failure rather than the last', () => {
    const first = recordAgUiTransportFailure(createAgentRunViewModel(), 'DNS failure');
    const second = recordAgUiTransportFailure(first, 'socket closed later');
    expect(second).toBe(first);
    expect(second.error?.message).toBe('DNS failure');
  });
});

describe('consumeAgUiEvents surfaces a pre-run failure to its caller', () => {
  async function* throwsImmediately(): AsyncGenerator<unknown> {
    throw new Error('fetch failed');
  }

  async function* neverYields(signal: AbortSignal): AsyncGenerator<unknown> {
    await new Promise<void>((resolve) => {
      signal.addEventListener('abort', () => resolve(), { once: true });
    });
  }

  it('reports the thrown reason instead of dropping it', async () => {
    // The throw path: gated by `if (failed !== before)` in the catch block,
    // which was false while the reducer declined to change an idle model.
    const store = createAgentRunStore();
    const result = await consumeAgUiEvents(throwsImmediately(), store);
    expect(result.consumed).toBe(0);
    expect(result.transportError?.message).toBe('fetch failed');
    expect(result.transportError?.source).toBe('transport');
    expect(result.snapshot.status).toBe('error');
  });

  it('reports an abort raised before the run starts', async () => {
    // The abort path reaches the same reducer through a different call site:
    // it assigns `.error` unconditionally, which was simply undefined before.
    const controller = new AbortController();
    const store = createAgentRunStore();
    const pending = consumeAgUiEvents(neverYields(controller.signal), store, {
      signal: controller.signal,
    });
    controller.abort();
    const result = await pending;
    expect(result.aborted).toBe(true);
    expect(result.transportError?.code).toBe('AG_UI_TRANSPORT_ABORTED');
    expect(result.snapshot.status).toBe('error');
  });
});
