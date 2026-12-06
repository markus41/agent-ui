import { describe, expect, it } from 'vitest';
import {
  createAgentRunViewModel,
  ingestAgUiEvent,
  reduceAgUiEvents,
  reduceAgUiEventsWithStats,
} from './reducer.js';
import { AG_UI_LIMITS } from './protocol.js';

const RUN_STARTED = { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' } as const;

describe('AG-UI run reducer', () => {
  it('reduces lifecycle and steps without consulting time or global state', () => {
    const events = [
      { type: 'RUN_STARTED', threadId: 'thread-1', runId: 'run-1', timestamp: 10 },
      { type: 'STEP_STARTED', stepName: 'research', timestamp: 11 },
      { type: 'STEP_FINISHED', stepName: 'research', timestamp: 12 },
      {
        type: 'RUN_FINISHED',
        threadId: 'thread-1',
        runId: 'run-1',
        timestamp: 13,
        result: { answer: 42 },
        outcome: { type: 'success' },
      },
    ];
    const first = reduceAgUiEvents(createAgentRunViewModel(), events);
    const second = reduceAgUiEvents(createAgentRunViewModel(), events);
    expect(first).toEqual(second);
    expect(first).toMatchObject({
      status: 'completed',
      threadId: 'thread-1',
      runId: 'run-1',
      startedAt: 10,
      finishedAt: 13,
      result: { answer: 42 },
      eventCount: 4,
    });
    expect(first.steps).toEqual([
      { name: 'research', status: 'complete', startedAt: 11, finishedAt: 12 },
    ]);
  });

  it('assembles streamed text and tolerates content-before-start with a visible issue', () => {
    const model = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Hel' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'lo' },
      { type: 'TEXT_MESSAGE_END', messageId: 'm1' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'late', delta: 'Recovered' },
    ]);
    expect(model.messages[0]).toMatchObject({ id: 'm1', text: 'Hello', status: 'complete' });
    expect(model.messages).toHaveLength(1);
    expect(model.validationIssues).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'invalid-sequence' })]),
    );
  });

  it('supports compact text chunks with an explicit first id', () => {
    const model = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      { type: 'TEXT_MESSAGE_CHUNK', messageId: 'm1', role: 'assistant', delta: 'A' },
      { type: 'TEXT_MESSAGE_CHUNK', delta: 'B' },
    ]);
    expect(model.messages).toEqual([
      expect.objectContaining({ id: 'm1', text: 'AB', status: 'streaming' }),
    ]);
  });

  it('finalizes compact streams when their id changes or the run ends', () => {
    const model = reduceAgUiEvents(createAgentRunViewModel(), [
      { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
      { type: 'TEXT_MESSAGE_CHUNK', messageId: 'm1', delta: 'One' },
      { type: 'TEXT_MESSAGE_CHUNK', messageId: 'm2', delta: 'Two' },
      { type: 'REASONING_MESSAGE_CHUNK', messageId: 'r1', delta: 'Visible' },
      { type: 'TOOL_CALL_CHUNK', toolCallId: 't1', toolCallName: 'search', delta: '{}' },
      {
        type: 'RUN_FINISHED',
        threadId: 'thread',
        runId: 'run',
        outcome: { type: 'success' },
      },
    ]);
    expect(model.messages).toEqual([
      expect.objectContaining({ id: 'm1', status: 'complete' }),
      expect.objectContaining({ id: 'm2', status: 'complete' }),
    ]);
    expect(model.reasoning[0]).toMatchObject({ id: 'r1', status: 'complete' });
    expect(model.toolCalls[0]).toMatchObject({ id: 't1', status: 'waiting', arguments: {} });
  });

  it('assembles tool arguments, parses them at end, and attaches results', () => {
    const model = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      {
        type: 'TOOL_CALL_START',
        toolCallId: 'tool-1',
        toolCallName: 'search',
        parentMessageId: 'm1',
      },
      { type: 'TOOL_CALL_ARGS', toolCallId: 'tool-1', delta: '{"query"' },
      { type: 'TOOL_CALL_ARGS', toolCallId: 'tool-1', delta: ':"AG-UI"}' },
      { type: 'TOOL_CALL_END', toolCallId: 'tool-1' },
      {
        type: 'TOOL_CALL_RESULT',
        toolCallId: 'tool-1',
        messageId: 'tool-message-1',
        content: '3 results',
      },
    ]);
    expect(model.toolCalls).toEqual([
      expect.objectContaining({
        id: 'tool-1',
        name: 'search',
        arguments: { query: 'AG-UI' },
        result: '3 results',
        status: 'completed',
      }),
    ]);
    expect(model.messages).toEqual([
      expect.objectContaining({ id: 'tool-message-1', role: 'tool', text: '3 results' }),
    ]);
  });

  it('records malformed completed tool arguments but preserves their source text', () => {
    const model = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      { type: 'TOOL_CALL_START', toolCallId: 'tool-1', toolCallName: 'search' },
      { type: 'TOOL_CALL_ARGS', toolCallId: 'tool-1', delta: '{bad' },
      { type: 'TOOL_CALL_END', toolCallId: 'tool-1' },
    ]);
    expect(model.toolCalls[0]).toMatchObject({ argumentsText: '{bad', status: 'waiting' });
    expect(model.validationIssues[0]?.message).toMatch(/invalid JSON arguments/u);
  });

  it('replaces state snapshots then applies RFC 6902 deltas immutably', () => {
    const snapshot = { plan: { status: 'draft' }, untouched: true };
    const model = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      { type: 'STATE_SNAPSHOT', snapshot },
      {
        type: 'STATE_DELTA',
        delta: [
          { op: 'replace', path: '/plan/status', value: 'ready' },
          { op: 'add', path: '/plan/owner', value: 'host' },
        ],
      },
    ]);
    expect(model.state).toEqual({ plan: { status: 'ready', owner: 'host' }, untouched: true });
    expect(snapshot).toEqual({ plan: { status: 'draft' }, untouched: true });
  });

  it('keeps the last synchronized state when a patch diverges', () => {
    const model = reduceAgUiEvents(createAgentRunViewModel({ state: { ok: true } }), [
      RUN_STARTED,
      { type: 'STATE_DELTA', delta: [{ op: 'replace', path: '/missing', value: true }] },
    ]);
    expect(model.state).toEqual({ ok: true });
    expect(model.validationIssues[0]).toMatchObject({ code: 'invalid-patch' });
  });

  it('applies activity snapshots, ignore-on-existing semantics, and deltas', () => {
    const model = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      {
        type: 'ACTIVITY_SNAPSHOT',
        messageId: 'activity-1',
        activityType: 'PLAN',
        content: { status: 'running', completed: 0 },
      },
      {
        type: 'ACTIVITY_SNAPSHOT',
        messageId: 'activity-1',
        activityType: 'PLAN',
        content: { status: 'ignored' },
        replace: false,
      },
      {
        type: 'ACTIVITY_DELTA',
        messageId: 'activity-1',
        activityType: 'PLAN',
        patch: [
          { op: 'replace', path: '/status', value: 'done' },
          { op: 'replace', path: '/completed', value: 1 },
        ],
      },
    ]);
    expect(model.activities).toEqual([
      { id: 'activity-1', activityType: 'PLAN', content: { status: 'done', completed: 1 } },
    ]);
  });

  it('keeps visible reasoning summaries separate from opaque encrypted carryover', () => {
    const model = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      { type: 'REASONING_START', messageId: 'reason-1' },
      { type: 'REASONING_MESSAGE_START', messageId: 'reason-1', role: 'reasoning' },
      { type: 'REASONING_MESSAGE_CONTENT', messageId: 'reason-1', delta: 'Checked sources.' },
      {
        type: 'REASONING_ENCRYPTED_VALUE',
        subtype: 'message',
        entityId: 'reason-1',
        encryptedValue: 'opaque-provider-value',
      },
      { type: 'REASONING_MESSAGE_END', messageId: 'reason-1' },
      { type: 'REASONING_END', messageId: 'reason-1' },
    ]);
    expect(model.reasoning).toEqual([
      {
        id: 'reason-1',
        summary: 'Checked sources.',
        status: 'complete',
        encryptedValue: 'opaque-provider-value',
      },
    ]);
    expect(model.encryptedCarryover).toEqual([
      { subtype: 'message', entityId: 'reason-1', value: 'opaque-provider-value' },
    ]);
  });

  it('hydrates messages, tools, activity, reasoning, and encrypted carryover from snapshots', () => {
    const model = reduceAgUiEvents(createAgentRunViewModel(), [
      RUN_STARTED,
      {
        type: 'MESSAGES_SNAPSHOT',
        messages: [
        { id: 'u1', role: 'user', content: 'Go' },
        {
          id: 'a1',
          role: 'assistant',
          content: 'Calling search',
          encryptedValue: 'message-carryover',
          toolCalls: [
            {
              id: 't1',
              type: 'function',
              function: { name: 'search', arguments: '{"q":"docs"}' },
              encryptedValue: 'tool-carryover',
            },
          ],
        },
        { id: 'activity-1', role: 'activity', activityType: 'SEARCH', content: { count: 2 } },
        {
          id: 'reason-1',
          role: 'reasoning',
          content: 'Compared sources.',
          encryptedValue: 'reason-carryover',
        },
        ],
      },
    ]);
    expect(model.messages).toHaveLength(2);
    expect(model.toolCalls[0]).toMatchObject({ id: 't1', arguments: { q: 'docs' } });
    expect(model.activities[0]).toMatchObject({ id: 'activity-1', content: { count: 2 } });
    expect(model.reasoning[0]).toMatchObject({ id: 'reason-1', summary: 'Compared sources.' });
    expect(model.encryptedCarryover).toHaveLength(3);
  });

  it('surfaces interrupt outcomes as a paused run with typed pending interrupts', () => {
    const model = reduceAgUiEvents(createAgentRunViewModel(), [
      { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
      {
        type: 'RUN_FINISHED',
        threadId: 'thread',
        runId: 'run',
        outcome: {
          type: 'interrupt',
          interrupts: [
            {
              id: 'approval-1',
              reason: 'tool_call',
              message: 'Approve deployment?',
              toolCallId: 'deploy-1',
              responseSchema: { type: 'boolean' },
            },
          ],
        },
      },
    ]);
    expect(model.status).toBe('interrupted');
    expect(model.interrupts).toEqual([
      expect.objectContaining({ id: 'approval-1', toolCallId: 'deploy-1' }),
    ]);
  });

  it('records invalid wire events instead of throwing or advancing accepted count', () => {
    const model = ingestAgUiEvent(createAgentRunViewModel(), {
      type: 'TEXT_MESSAGE_CONTENT',
      delta: 'missing id',
    });
    expect(model.eventCount).toBe(0);
    expect(model.rejectedEventCount).toBe(1);
    expect(model.validationIssues[0]).toMatchObject({ code: 'invalid-event' });
  });

  it('coalesces 1,000 compatible deltas into one streaming reduction', () => {
    const events = [
      RUN_STARTED,
      { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' },
      ...Array.from({ length: 1_000 }, () => ({
        type: 'TEXT_MESSAGE_CONTENT',
        messageId: 'm1',
        delta: 'x',
      })),
    ];
    const result = reduceAgUiEventsWithStats(createAgentRunViewModel(), events);
    expect(result.reductionCount).toBe(3);
    expect(result.snapshot).toMatchObject({ eventCount: 1_002, rejectedEventCount: 0 });
    expect(result.snapshot.messages[0]?.text).toBe('x'.repeat(1_000));
  });

  it('consumes a finite iterable incrementally', () => {
    let reads = 0;
    function* events() {
      reads += 1;
      yield RUN_STARTED;
      reads += 1;
      yield { type: 'RUN_FINISHED', threadId: 'thread', runId: 'run' };
    }
    const result = reduceAgUiEventsWithStats(createAgentRunViewModel(), events());
    expect(reads).toBe(2);
    expect(result.snapshot).toMatchObject({ status: 'completed', eventCount: 2, rejectedEventCount: 0 });
  });

  it('stops an infinite iterable at the event batch hard cap', () => {
    let closed = false;
    function* events() {
      try {
        while (true) yield RUN_STARTED;
      } finally {
        closed = true;
      }
    }
    const result = reduceAgUiEventsWithStats(createAgentRunViewModel(), events());
    expect(result.snapshot.eventCount + result.snapshot.rejectedEventCount).toBe(
      AG_UI_LIMITS.maxEventBatchSize + 1,
    );
    expect(result.snapshot.validationIssues.at(-1)?.message).toContain('event batch exceeds');
    expect(closed).toBe(true);
  });

  it.each([
    ['the exact event cap', AG_UI_LIMITS.maxEventBatchSize, 0, false],
    ['one event over the cap', AG_UI_LIMITS.maxEventBatchSize + 1, 1, true],
  ] as const)('closes %s exactly when overflow is observed', (_label, size, expectedReturns, overflowed) => {
    let nextCalls = 0;
    let returnCalls = 0;
    const events: Iterable<unknown> = {
      [Symbol.iterator]() {
        return {
          next() {
            nextCalls += 1;
            return nextCalls <= size
              ? { done: false as const, value: RUN_STARTED }
              : { done: true as const, value: undefined };
          },
          return() {
            returnCalls += 1;
            return { done: true as const, value: undefined };
          },
        };
      },
    };

    const result = reduceAgUiEventsWithStats(createAgentRunViewModel(), events);

    expect(nextCalls).toBe(AG_UI_LIMITS.maxEventBatchSize + 1);
    expect(returnCalls).toBe(expectedReturns);
    expect(result.snapshot.validationIssues.some((issue) => issue.message.includes('event batch exceeds'))).toBe(
      overflowed,
    );
  });

  it('keeps metadata and invalid-frame boundaries out of delta coalescing', () => {
    const oversized = 'x'.repeat(AG_UI_LIMITS.maxDeltaCharacters + 1);
    const result = reduceAgUiEventsWithStats(createAgentRunViewModel(), [
      RUN_STARTED,
      { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'a', timestamp: 1 },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'b', timestamp: 2 },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: oversized },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'c', timestamp: 2 },
    ]);
    expect(result).toMatchObject({ reductionCount: 5, snapshot: { eventCount: 5, rejectedEventCount: 1 } });
    expect(result.snapshot.messages[0]?.text).toBe('abc');
  });
});
