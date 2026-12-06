import { describe, expect, it, vi } from 'vitest';
import {
  consumeAgUiEvents,
  createAgentRunStore,
  subscribeAgentRunSelector,
} from './store.js';
import { AG_UI_LIMITS } from './protocol.js';

describe('host-safe AG-UI store', () => {
  it('publishes immutable snapshots and supports unsubscribe', () => {
    const store = createAgentRunStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    const before = store.getSnapshot();
    store.dispatch({ type: 'RUN_STARTED', threadId: 'thread', runId: 'run' });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(store.getSnapshot());
    expect(store.getSnapshot()).not.toBe(before);
    unsubscribe();
    store.dispatch({ type: 'RUN_ERROR', message: 'failed' });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('coalesces dispatchMany into one host notification', () => {
    const store = createAgentRunStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.dispatchMany([
      { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
      { type: 'TEXT_MESSAGE_START', messageId: 'm1' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Hello' },
      { type: 'TEXT_MESSAGE_END', messageId: 'm1' },
    ]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().messages[0]).toMatchObject({ text: 'Hello', status: 'complete' });
  });

  it('bounds an infinite all-valid JSON iterable without multiplying notifications', () => {
    let closed = false;
    function* frames() {
      try {
        while (true) {
          yield JSON.stringify({ type: 'RUN_STARTED', threadId: 'thread', runId: 'run' });
        }
      } finally {
        closed = true;
      }
    }
    const store = createAgentRunStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.dispatchJsonMany?.(frames());
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().eventCount + store.getSnapshot().rejectedEventCount).toBe(
      AG_UI_LIMITS.maxEventBatchSize + 1,
    );
    expect(store.getSnapshot().validationIssues.at(-1)?.message).toContain('frame batch exceeds');
    expect(closed).toBe(true);
  });

  it.each([
    ['the exact JSON frame cap', AG_UI_LIMITS.maxEventBatchSize, 0, false],
    ['one JSON frame over the cap', AG_UI_LIMITS.maxEventBatchSize + 1, 1, true],
  ] as const)('closes %s exactly when overflow is observed', (_label, size, expectedReturns, overflowed) => {
    let nextCalls = 0;
    let returnCalls = 0;
    const frame = JSON.stringify({ type: 'RUN_STARTED', threadId: 'thread', runId: 'run' });
    const frames: Iterable<string> = {
      [Symbol.iterator]() {
        return {
          next() {
            nextCalls += 1;
            return nextCalls <= size
              ? { done: false as const, value: frame }
              : { done: true as const, value: undefined };
          },
          return() {
            returnCalls += 1;
            return { done: true as const, value: undefined };
          },
        };
      },
    };

    const store = createAgentRunStore();
    store.dispatchJsonMany?.(frames);

    expect(nextCalls).toBe(AG_UI_LIMITS.maxEventBatchSize + 1);
    expect(returnCalls).toBe(expectedReturns);
    expect(store.getSnapshot().validationIssues.some((issue) => issue.message.includes('frame batch exceeds'))).toBe(
      overflowed,
    );
  });

  it('isolates listener failures from sibling subscribers and reduction', () => {
    const onListenerError = vi.fn();
    const store = createAgentRunStore({ onListenerError });
    const healthy = vi.fn();
    store.subscribe(() => {
      throw new Error('host failed');
    });
    store.subscribe(healthy);
    expect(() => store.dispatch({ type: 'RUN_STARTED', threadId: 'thread', runId: 'run' })).not.toThrow();
    expect(onListenerError).toHaveBeenCalledTimes(1);
    expect(healthy).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().status).toBe('running');
  });

  it('delivers committed snapshots in order during reentrant dispatch', () => {
    const store = createAgentRunStore();
    const observed: Array<[string, number]> = [];
    store.subscribe((snapshot) => {
      if (snapshot.eventCount === 1) {
        store.dispatch({ type: 'TEXT_MESSAGE_START', messageId: 'm1' });
      }
    });
    store.subscribe((snapshot) => observed.push([snapshot.status, snapshot.eventCount]));

    store.dispatch({ type: 'RUN_STARTED', threadId: 'thread', runId: 'run' });

    expect(observed).toEqual([
      ['running', 1],
      ['running', 2],
    ]);
  });

  it('parses JSON at the boundary and records malformed frames', () => {
    const store = createAgentRunStore();
    store.dispatchJson('{"type":"RUN_STARTED","threadId":"thread","runId":"run"}');
    store.dispatchJson('{');
    expect(store.getSnapshot()).toMatchObject({ status: 'running', rejectedEventCount: 1 });
    expect(store.getSnapshot().validationIssues[0]?.code).toBe('invalid-json');
  });

  it('consumes any AsyncIterable transport without a client SDK runtime', async () => {
    async function* events() {
      yield JSON.stringify({ type: 'RUN_STARTED', threadId: 'thread', runId: 'run' });
      yield JSON.stringify({
        type: 'RUN_FINISHED',
        threadId: 'thread',
        runId: 'run',
        outcome: { type: 'success' },
      });
    }
    const store = createAgentRunStore();
    const result = await consumeAgUiEvents(events(), store, { jsonStrings: true });
    expect(result).toMatchObject({ consumed: 2, rejected: 0, aborted: false });
    expect(result.snapshot.status).toBe('completed');
  });

  it('bounds high-volume streaming notifications while retaining every adjacent delta', async () => {
    async function* events() {
      yield { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' };
      yield { type: 'TEXT_MESSAGE_START', messageId: 'm1' };
      for (let index = 0; index < 1_000; index += 1) {
        yield { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: String(index % 10) };
      }
      yield { type: 'RUN_FINISHED', threadId: 'thread', runId: 'run' };
    }
    const store = createAgentRunStore();
    const listener = vi.fn();
    store.subscribe(listener);

    const result = await consumeAgUiEvents(events(), store, { maxBatchSize: 128 });

    expect(result).toMatchObject({ consumed: 1_003, rejected: 0, aborted: false, truncated: false });
    expect(result.snapshot).toMatchObject({ eventCount: 1_003, status: 'completed' });
    expect(result.snapshot.messages[0]?.text).toBe('0123456789'.repeat(100));
    expect(listener.mock.calls.length).toBeLessThanOrEqual(8);
  });

  it('hard-caps an untrusted maxBatchSize option', async () => {
    async function* events() {
      yield { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' };
      for (let index = 0; index < 1_001; index += 1) {
        yield { type: 'TEXT_MESSAGE_CONTENT', messageId: 'missing', delta: String(index) };
      }
      yield { type: 'RUN_FINISHED', threadId: 'thread', runId: 'run' };
    }
    const listener = vi.fn();
    const store = createAgentRunStore();
    store.subscribe(listener);
    await consumeAgUiEvents(events(), store, { maxBatchSize: Number.MAX_VALUE });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('flushes a partial batch after the configured delay', async () => {
    vi.useFakeTimers();
    let release: (() => void) | undefined;
    const blocked = new Promise<void>((resolve) => { release = resolve; });
    async function* events() {
      yield { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' };
      yield { type: 'TEXT_MESSAGE_START', messageId: 'm1' };
      yield { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'visible' };
      await blocked;
      yield { type: 'RUN_FINISHED', threadId: 'thread', runId: 'run' };
    }
    const store = createAgentRunStore();
    const listener = vi.fn();
    store.subscribe(listener);
    const consumption = consumeAgUiEvents(events(), store, { flushIntervalMs: 20 });
    await vi.advanceTimersByTimeAsync(19);
    expect(listener).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().messages[0]?.text).toBe('visible');
    release?.();
    await consumption;
    vi.useRealTimers();
  });

  it('preserves exact consumed and rejected counts across a JSON batch', async () => {
    async function* events() {
      yield JSON.stringify({ type: 'RUN_STARTED', threadId: 'thread', runId: 'run' });
      yield '{';
      yield JSON.stringify({ type: 'TEXT_MESSAGE_CONTENT', messageId: 'missing', delta: 'rejected sequence' });
      yield JSON.stringify({ type: 'RUN_FINISHED', threadId: 'thread', runId: 'run' });
    }
    const result = await consumeAgUiEvents(events(), createAgentRunStore(), { jsonStrings: true });
    expect(result).toMatchObject({ consumed: 4, rejected: 1, snapshot: { eventCount: 3 } });
    expect(result.snapshot.validationIssues.map((issue) => issue.code)).toEqual(['invalid-json', 'invalid-sequence']);
  });

  it('notifies selector subscribers only when their selection changes', () => {
    const store = createAgentRunStore();
    const listener = vi.fn();
    const unsubscribe = subscribeAgentRunSelector(store, (snapshot) => snapshot.status, listener);
    store.dispatch({ type: 'CUSTOM', name: 'trace', value: 1 });
    store.dispatch({ type: 'RUN_STARTED', threadId: 'thread', runId: 'run' });
    store.dispatch({ type: 'TEXT_MESSAGE_START', messageId: 'm1' });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(
      'running',
      expect.objectContaining({ status: 'running', eventCount: 2 }),
    );
    unsubscribe();
  });

  it('resets explicitly without retaining protocol data', () => {
    const store = createAgentRunStore();
    store.dispatch({ type: 'RUN_STARTED', threadId: 'thread', runId: 'run' });
    store.reset();
    expect(store.getSnapshot()).toMatchObject({ status: 'idle', eventCount: 0 });
  });

  it('aborts a blocked iterator and requests transport closure', async () => {
    const controller = new AbortController();
    let returned = false;
    const source: AsyncIterable<unknown> = {
      [Symbol.asyncIterator]() {
        return {
          next: () => new Promise<IteratorResult<unknown>>(() => undefined),
          return: async () => {
            returned = true;
            return { done: true, value: undefined };
          },
        };
      },
    };
    const consumption = consumeAgUiEvents(source, createAgentRunStore(), {
      signal: controller.signal,
    });
    controller.abort();
    const result = await consumption;
    expect(result).toMatchObject({ consumed: 0, aborted: true });
    expect(returned).toBe(true);
  });

  it('awaits cooperative iterator disposal before resolving', async () => {
    const controller = new AbortController();
    let finishDisposal: (() => void) | undefined;
    const disposal = new Promise<void>((resolve) => { finishDisposal = resolve; });
    let disposed = false;
    const source: AsyncIterable<unknown> = {
      [Symbol.asyncIterator]() {
        return {
          next: () => new Promise<IteratorResult<unknown>>(() => undefined),
          return: async () => {
            await disposal;
            disposed = true;
            return { done: true, value: undefined };
          },
        };
      },
    };
    const consumption = consumeAgUiEvents(source, createAgentRunStore(), { signal: controller.signal });
    let settled = false;
    void consumption.then(() => { settled = true; });
    controller.abort();
    await Promise.resolve();
    await Promise.resolve();
    expect(settled).toBe(false);
    finishDisposal?.();
    await expect(consumption).resolves.toMatchObject({ aborted: true });
    expect(disposed).toBe(true);
  });

  it('bounds noncooperative iterator disposal with a fixed timeout', async () => {
    vi.useFakeTimers();
    try {
      const controller = new AbortController();
      const source: AsyncIterable<unknown> = {
        [Symbol.asyncIterator]() {
          return {
            next: () => new Promise<IteratorResult<unknown>>(() => undefined),
            return: () => new Promise<IteratorResult<unknown>>(() => undefined),
          };
        },
      };
      const consumption = consumeAgUiEvents(source, createAgentRunStore(), { signal: controller.signal });
      let settled = false;
      void consumption.then(() => { settled = true; });
      controller.abort();
      await Promise.resolve();
      await Promise.resolve();

      await vi.advanceTimersByTimeAsync(99);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await expect(consumption).resolves.toMatchObject({ aborted: true });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('flushes buffered state before abort and transport error notifications', async () => {
    const controller = new AbortController();
    let yielded = false;
    const abortedSource: AsyncIterable<unknown> = {
      [Symbol.asyncIterator]() {
        return {
          next: async () => {
            if (!yielded) {
              yielded = true;
              return { done: false, value: { type: 'RUN_STARTED', threadId: 'thread', runId: 'abort' } };
            }
            return new Promise<IteratorResult<unknown>>(() => undefined);
          },
          return: async () => ({ done: true, value: undefined }),
        };
      },
    };
    const abortedStore = createAgentRunStore();
    const abortedStatuses: string[] = [];
    abortedStore.subscribe((snapshot) => abortedStatuses.push(snapshot.status));
    const abortedConsumption = consumeAgUiEvents(abortedSource, abortedStore, { signal: controller.signal });
    await Promise.resolve();
    await Promise.resolve();
    controller.abort();
    await abortedConsumption;
    expect(abortedStatuses).toEqual(['running', 'error']);

    async function* failedSource() {
      yield { type: 'RUN_STARTED', threadId: 'thread', runId: 'error' };
      throw new Error('disconnected');
    }
    const failedStore = createAgentRunStore();
    const failedStatuses: string[] = [];
    failedStore.subscribe((snapshot) => failedStatuses.push(snapshot.status));
    const failedResult = await consumeAgUiEvents(failedSource(), failedStore);
    expect(failedStatuses).toEqual(['running', 'error']);
    expect(failedResult.transportError?.message).toBe('disconnected');
  });
});
