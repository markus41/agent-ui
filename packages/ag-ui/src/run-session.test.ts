import { Deferred, Effect, Fiber } from 'effect';
import { expect, it, vi } from 'vitest';
import { openEffectRunSession, type AgUiReplayConnection } from './effect-stream.js';
import { createAgentRunStore } from './store.js';

const identity = { threadId: 'thread', runId: 'run' };
const started = { type: 'RUN_STARTED', ...identity };
const chunk = (delta: string) => ({ type: 'TEXT_MESSAGE_CHUNK', messageId: 'answer', delta });
const cancelled = { type: 'RUN_FINISHED', ...identity, outcome: { type: 'cancelled' } };
const complete = { type: 'RUN_FINISHED', ...identity };
const full = { kind: 'full' } as const;
const suffix = (after: string) => ({ kind: 'suffix', after }) as const;

function sse(event: unknown, id?: string) {
  return `${id === undefined ? '' : `id: ${id}\n`}data: ${JSON.stringify(event)}\n\n`;
}

function connect(data: string, replay: AgUiReplayConnection['replay'] = full) {
  return { ...identity, response: new Response(data), replay };
}

it('replays a suffix once and distinguishes a disconnect from confirmed cancellation', async () => {
  const store = createAgentRunStore();
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const session = yield* openEffectRunSession(store, identity);
    expect(yield* session.connect(connect(sse(started, '1') + sse(chunk('A'), '2')))).toEqual({ kind: 'disconnected' });
    expect(store.getSnapshot()).toMatchObject({ status: 'running', messages: [{ text: 'A' }] });
    expect(session.lastEventId()).toBe('2');

    expect(yield* session.connect(connect(sse(chunk('B'), '3'), suffix('1')))).toMatchObject({ kind: 'invalid' });
    expect(yield* session.connect(connect(sse(chunk('changed'), '2'), suffix('2')))).toMatchObject({ kind: 'invalid' });
    expect(yield* session.connect(connect(sse(chunk('unidentified')), suffix('2')))).toMatchObject({ kind: 'invalid' });
    expect(store.getSnapshot()).toMatchObject({ status: 'running', messages: [{ text: 'A' }] });

    const replay = sse(chunk('A'), '2') + sse(chunk('B'), '3') + sse(cancelled, '4');
    expect(yield* session.connect(connect(replay, suffix('2')))).toEqual({ kind: 'finished', status: 'cancelled' });
    expect(store.getSnapshot()).toMatchObject({ status: 'cancelled', messages: [{ text: 'AB' }], eventCount: 4 });
    expect(session.lastEventId()).toBeUndefined();
  })));
});

it('validates full replay without SSE IDs and never regresses the visible snapshot', async () => {
  const store = createAgentRunStore();
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const session = yield* openEffectRunSession(store, identity);
    const prefix = sse(started) + sse(chunk('A')) + sse(chunk('B'));
    yield* session.connect(connect(prefix));
    const initial = store.getSnapshot();
    expect(initial).toMatchObject({ status: 'running', messages: [{ text: 'AB' }] });
    expect(session.lastEventId()).toBeUndefined();

    expect(yield* session.connect(connect(sse(started) + sse(chunk('A'))))).toEqual({ kind: 'disconnected' });
    expect(store.getSnapshot()).toBe(initial);
    expect(yield* session.connect(connect(sse(started) + sse(chunk('Z')) + sse(complete)))).toMatchObject({ kind: 'invalid' });
    expect(store.getSnapshot()).toBe(initial);
    expect(yield* session.connect(connect(prefix + sse(chunk('C')) + sse(complete)))).toEqual({ kind: 'finished', status: 'completed' });
    expect(store.getSnapshot()).toMatchObject({ messages: [{ text: 'ABC' }], eventCount: 5 });
  })));
});

it('rejects a different run before changing the store and ignores unterminated SSE data', async () => {
  const store = createAgentRunStore();
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const session = yield* openEffectRunSession(store, identity);
    const before = store.getSnapshot();
    expect(yield* session.connect({ ...connect(sse(started)), runId: 'other' })).toMatchObject({ kind: 'invalid' });
    expect(yield* session.connect(connect(sse({ ...started, threadId: 'other' })))).toMatchObject({ kind: 'invalid' });
    expect(store.getSnapshot()).toBe(before);

    const prefix = sse(started, 'start');
    expect(yield* session.connect(connect(prefix + sse(chunk('truncated'), 'lost').trimEnd()))).toEqual({ kind: 'disconnected' });
    expect(store.getSnapshot()).toMatchObject({ status: 'running', messages: [], eventCount: 1 });
    expect(session.lastEventId()).toBe('start');
    const foreign = sse({ ...cancelled, runId: 'other' }, 'cancel-other');
    expect(yield* session.connect(connect(foreign, suffix('start')))).toMatchObject({ kind: 'invalid' });
    expect(store.getSnapshot().status).toBe('running');
  })));
});

it('fences buffered frames from a replaced reader and cancels the body', async () => {
  const store = createAgentRunStore();
  const cancel = vi.fn();
  const encoder = new TextEncoder();
  const prefix = sse(started, '1') + sse(chunk('A'), '2');
  const response = new Response(new ReadableStream({
    start: controller => controller.enqueue(encoder.encode(prefix + sse(chunk('stale'), '3'))),
    cancel,
  }));

  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const session = yield* openEffectRunSession(store, identity);
    const replaced = yield* Deferred.make<void>();
    const unsubscribe = store.subscribe(snapshot => {
      if (snapshot.eventCount === 2) Effect.runSync(Deferred.succeed(replaced, undefined));
    });
    const first = yield* Effect.forkChild(session.connect({ ...identity, response, replay: full }));
    yield* Deferred.await(replaced);
    expect(yield* session.connect(connect(sse(chunk('B'), '3') + sse(complete, '4'), suffix('2')))).toMatchObject({ kind: 'finished' });
    expect(yield* Fiber.join(first)).toEqual({ kind: 'superseded' });
    unsubscribe();
  })));
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(response.body?.locked).toBe(false);
  expect(store.getSnapshot()).toMatchObject({ status: 'completed', messages: [{ text: 'AB' }] });
});

it('releases the reader when the owning scope closes and keeps partial state', async () => {
  const store = createAgentRunStore();
  const cancel = vi.fn(() => new Promise<void>(() => {}));
  const response = new Response(new ReadableStream({
    start: controller => controller.enqueue(new TextEncoder().encode(sse(started) + sse(chunk('partial')))),
    cancel,
  }));
  await Effect.runPromise(Effect.gen(function* () {
    const ready = yield* Deferred.make<void>();
    const unsubscribe = store.subscribe(snapshot => {
      if (snapshot.eventCount === 2) Effect.runSync(Deferred.succeed(ready, undefined));
    });
    const reader = yield* Effect.scoped(Effect.gen(function* () {
      const session = yield* openEffectRunSession(store, identity);
      const fiber = yield* Effect.forkDetach(session.connect({ ...identity, response, replay: full }));
      yield* Deferred.await(ready);
      return fiber;
    }));
    expect(yield* Fiber.join(reader)).toEqual({ kind: 'disconnected' });
    unsubscribe();
  }));
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(response.body?.locked).toBe(false);
  expect(store.getSnapshot()).toMatchObject({ status: 'running', messages: [{ text: 'partial' }] });
});
