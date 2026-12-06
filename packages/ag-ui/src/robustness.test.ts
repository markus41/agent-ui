import { describe, expect, it } from 'vitest';
import { createAgentRunViewModel, reduceAgUiEvents } from './reducer.js';
import { consumeAgUiEvents, createAgentRunStore } from './store.js';
import { AG_UI_LIMITS } from './protocol.js';

const START = { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' } as const;

describe('AG-UI hostile-input and lifecycle invariants', () => {
  it('snapshots a changing getter once before reduction', () => {
    let reads = 0;
    const event = { type: 'STATE_SNAPSHOT' } as Record<string, unknown>;
    Object.defineProperty(event, 'snapshot', {
      enumerable: true,
      get() {
        reads += 1;
        if (reads > 1) throw new Error('second read');
        return { safe: true };
      },
    });
    const store = createAgentRunStore();
    store.dispatch(START);
    expect(() => store.dispatch(event)).not.toThrow();
    expect(store.getSnapshot().state).toEqual({ safe: true });
  });

  it('rejects overlapping, foreign, and post-terminal run events without corruption', () => {
    const active = reduceAgUiEvents(createAgentRunViewModel(), [
      START,
      { type: 'RUN_STARTED', threadId: 'other', runId: 'other' },
      { type: 'RUN_FINISHED', threadId: 'thread', runId: 'foreign' },
    ]);
    expect(active).toMatchObject({ status: 'running', threadId: 'thread', runId: 'run' });
    const terminal = reduceAgUiEvents(active, [
      { type: 'RUN_FINISHED', threadId: 'thread', runId: 'run' },
      { type: 'TEXT_MESSAGE_CHUNK', messageId: 'late', delta: 'ignored' },
    ]);
    expect(terminal.status).toBe('completed');
    expect(terminal.messages).toHaveLength(0);
  });

  it('merges same-thread run input and isolates a new thread', () => {
    const previous = reduceAgUiEvents(createAgentRunViewModel(), [
      START,
      { type: 'MESSAGES_SNAPSHOT', messages: [{ id: 'old', role: 'user', content: 'history' }] },
      { type: 'RUN_FINISHED', threadId: 'thread', runId: 'run' },
      {
        type: 'RUN_STARTED',
        threadId: 'thread',
        runId: 'next',
        input: {
          threadId: 'thread',
          runId: 'next',
          messages: [{ id: 'new', role: 'user', content: 'delta' }],
          tools: [],
          context: [],
        },
      },
    ]);
    expect(previous.messages.map((message) => message.id)).toEqual(['old', 'new']);
    const isolated = reduceAgUiEvents(previous, [
      { type: 'RUN_ERROR', message: 'done' },
      { type: 'RUN_STARTED', threadId: 'other', runId: 'other' },
    ]);
    expect(isolated.messages).toHaveLength(0);
  });

  it('backfills tool-first parent links and rejects result message collisions', () => {
    const model = reduceAgUiEvents(createAgentRunViewModel(), [
      START,
      { type: 'TOOL_CALL_START', toolCallId: 'tool', toolCallName: 'search', parentMessageId: 'parent' },
      { type: 'TOOL_CALL_END', toolCallId: 'tool' },
      { type: 'TEXT_MESSAGE_START', messageId: 'parent', role: 'assistant' },
      { type: 'TEXT_MESSAGE_END', messageId: 'parent' },
      { type: 'TOOL_CALL_RESULT', toolCallId: 'tool', messageId: 'parent', content: 'must not replace' },
    ]);
    expect(model.messages).toEqual([
      expect.objectContaining({ id: 'parent', role: 'assistant', toolCallIds: ['tool'] }),
    ]);
    expect(model.toolCalls[0]).toMatchObject({ status: 'waiting' });
  });

  it('owns interrupt metadata and preserves terminal token usage', () => {
    const metadata = { approval: { risk: 'low' } };
    const store = createAgentRunStore();
    store.dispatch(START);
    store.dispatch({
      type: 'RUN_FINISHED',
      threadId: 'thread',
      runId: 'run',
      outcome: { type: 'interrupt', interrupts: [{ id: 'i', reason: 'approval', metadata }] },
      usage: [{ provider: 'openai', totalTokens: 12 }],
    });
    metadata.approval.risk = 'changed';
    expect(store.getSnapshot().interrupts[0]?.metadata).toEqual({ approval: { risk: 'low' } });
    expect(store.getSnapshot().usage).toEqual([expect.objectContaining({ totalTokens: 12 })]);
  });

  it('bounds malformed-frame diagnostics', () => {
    const store = createAgentRunStore();
    for (let index = 0; index < AG_UI_LIMITS.maxValidationIssues + 20; index += 1) store.dispatch({});
    expect(store.getSnapshot().validationIssues).toHaveLength(AG_UI_LIMITS.maxValidationIssues);
    store.dispatchJson('x'.repeat(AG_UI_LIMITS.maxJsonFrameCharacters + 1));
    expect(store.getSnapshot().rejectedEventCount).toBe(AG_UI_LIMITS.maxValidationIssues + 21);
  });

  it('bounds object-event strings and accumulated streamed entities', () => {
    const store = createAgentRunStore();
    store.dispatch(START);
    store.dispatch({
      type: 'MESSAGES_SNAPSHOT',
      messages: [
        {
          id: 'oversized',
          role: 'assistant',
          content: 'x'.repeat(AG_UI_LIMITS.maxJsonStringCharacters + 1),
        },
      ],
    });
    expect(store.getSnapshot()).toMatchObject({ rejectedEventCount: 1, messages: [] });

    const events: unknown[] = [];
    for (let index = 0; index <= AG_UI_LIMITS.maxMessages; index += 1) {
      events.push(
        { type: 'TEXT_MESSAGE_START', messageId: `m${index}`, role: 'assistant' },
        { type: 'TEXT_MESSAGE_END', messageId: `m${index}` },
      );
    }
    store.dispatchMany(events);
    expect(store.getSnapshot().messages).toHaveLength(AG_UI_LIMITS.maxMessages);
    const issuesBefore = store.getSnapshot().validationIssues.length;
    store.dispatch({ type: 'RUN_FINISHED', threadId: 'thread', runId: 'run' });
    store.dispatch({
      type: 'RUN_STARTED',
      threadId: 'thread',
      runId: 'next',
      input: {
        threadId: 'thread',
        runId: 'next',
        messages: [{ id: 'overflow', role: 'user', content: 'new' }],
        tools: [],
        context: [],
      },
    });
    expect(store.getSnapshot().validationIssues.length).toBe(issuesBefore + 1);
    expect(store.getSnapshot().messages).toHaveLength(AG_UI_LIMITS.maxMessages);
  });

  it('turns truncated and rejected transports into terminal host state', async () => {
    async function* truncated() {
      yield START;
    }
    const truncatedResult = await consumeAgUiEvents(truncated(), createAgentRunStore());
    expect(truncatedResult).toMatchObject({ truncated: true, snapshot: { status: 'error' } });

    const failed: AsyncIterable<unknown> = {
      [Symbol.asyncIterator]() {
        let first = true;
        return {
          next: async () => {
            if (first) {
              first = false;
              return { done: false, value: START };
            }
            throw new Error('connection lost');
          },
        };
      },
    };
    const failedResult = await consumeAgUiEvents(failed, createAgentRunStore());
    expect(failedResult.transportError).toMatchObject({ source: 'transport', message: 'connection lost' });
    expect(failedResult.snapshot.status).toBe('error');
  });
});
