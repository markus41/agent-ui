import { CATALOG_ID } from '@ahling_dev/agent-ui-core';
import { Deferred, Effect, Fiber } from 'effect';
import { expect, it, vi } from 'vitest';
import { mountEffectSurface, type A2UIAgentFunctionCall } from './effect-surface.js';

const create = {
  version: '1.0',
  createSurface: { surfaceId: 'review', dataModel: { available: 42 } },
};

function rendererCall(functionCallId: string, catalogId = CATALOG_ID, surfaceId: string | undefined = 'review') {
  return {
    version: '1.0',
    callRendererFunction: {
      functionCallId,
      ...(surfaceId === undefined ? {} : { surfaceId }),
      callFunction: { '@call': 'readCount', catalogId, args: { value: { '@path': '/available' } } },
    },
  };
}

it('routes approved renderer calls with the selected surface data and echo correlation', async () => {
  const element = document.createElement('div');
  const handler = vi.fn(({ args }: { args: Readonly<Record<string, unknown>> }) => Effect.succeed(args.value));
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const host = yield* mountEffectSurface({
      element, surfaceId: 'review', acceptedVersions: ['1.0'], onAction: () => Effect.void,
      functionRpc: { rendererFunctions: { [CATALOG_ID]: { readCount: handler } } },
    });
    const initial = yield* host.apply(create);
    expect(initial.accepted).toBe(true);
    expect(yield* host.applyJson(JSON.stringify(rendererCall('first')))).toMatchObject({
      accepted: true, revision: initial.revision,
      functionResponse: { version: '1.0', rendererFunctionResponse: { functionCallId: 'first', value: 42 } },
    });
    expect(yield* host.apply(rendererCall('first'))).toMatchObject({ accepted: false });
    expect(yield* host.apply(rendererCall('second', 'aui://unmapped'))).toMatchObject({
      functionResponse: { rendererFunctionResponse: { functionCallId: 'second', error: { code: 'INVALID_FUNCTION_CALL' } } },
    });
    expect(yield* host.apply(rendererCall('third', CATALOG_ID, 'other'))).toMatchObject({
      functionResponse: { rendererFunctionResponse: { functionCallId: 'third', error: { code: 'INVALID_FUNCTION_CALL' } } },
    });
    expect(handler).toHaveBeenCalledTimes(1);
  })));
});

it('delivers the correlated agent response only once and rejects ungranted sends', async () => {
  const element = document.createElement('div');
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const sent = yield* Deferred.make<A2UIAgentFunctionCall>();
    const host = yield* mountEffectSurface({
      element, surfaceId: 'review', acceptedVersions: ['1.0'], onAction: () => Effect.void,
      functionRpc: {
        agentFunctions: { [CATALOG_ID]: ['getStatus'] },
        send: message => Effect.asVoid(Deferred.succeed(sent, message)),
      },
    });
    yield* host.apply(create);
    expect(yield* Effect.result(host.callAgent({ name: 'unknown', args: {} }))).toMatchObject({
      _tag: 'Failure', failure: { code: 'INVALID_FUNCTION_CALL' },
    });
    const caller = yield* Effect.forkChild(host.callAgent({ name: 'getStatus', args: { id: 'record' } }));
    const outgoing = yield* Deferred.await(sent);
    expect(outgoing.callAgentFunction).toMatchObject({
      surfaceId: 'review', callFunction: { '@call': 'getStatus', catalogId: CATALOG_ID, args: { id: 'record' } },
    });
    const reply = (functionCallId: string) => ({
      version: '1.0', agentFunctionResponse: { functionCallId, value: { state: 'open' } },
    });
    expect(yield* host.apply(reply('someone-else'))).toMatchObject({ accepted: false });
    expect(yield* host.apply(reply(outgoing.callAgentFunction.functionCallId))).toMatchObject({ accepted: true });
    expect(yield* Fiber.join(caller)).toEqual({ state: 'open' });
    expect(yield* host.apply(reply(outgoing.callAgentFunction.functionCallId))).toMatchObject({ accepted: false });
  })));
});

it('preflights nested calls and resolves aliases against the active catalog', async () => {
  const addOne = vi.fn(({ args }: { args: Readonly<Record<string, unknown>> }) => Effect.succeed(Number(args.value) + 1));
  const echo = ({ args }: { args: Readonly<Record<string, unknown>> }) => Effect.succeed(args);
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const host = yield* mountEffectSurface({
      element: document.createElement('div'), surfaceId: 'review', acceptedVersions: ['1.0'],
      onAction: () => Effect.void,
      functionRpc: { rendererFunctions: { [CATALOG_ID]: { addOne, echo } } },
    });
    yield* host.apply(create);
    const nested = { call: 'addOne', args: { value: { path: '/available' } } };
    const invoke = (functionCallId: string, args: Record<string, unknown>) => host.apply({
      version: '1.0',
      callRendererFunction: {
        surfaceId: 'review', functionCallId, callFunction: { call: 'echo', catalogId: CATALOG_ID, args },
      },
    });

    expect(yield* invoke('denied', { allowed: nested, denied: { '@call': 'missing' } })).toMatchObject({
      functionResponse: { rendererFunctionResponse: { error: { code: 'INVALID_FUNCTION_CALL' } } },
    });
    expect(addOne).not.toHaveBeenCalled();
    expect(yield* invoke('allowed', { values: [nested] })).toMatchObject({
      functionResponse: { rendererFunctionResponse: { value: { values: [43] } } },
    });
  })));
});

it('uses an empty data model when an invocation omits the surface ID', async () => {
  const handler = vi.fn(({ args }: { args: Readonly<Record<string, unknown>> }) => Effect.succeed(args.value));
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const host = yield* mountEffectSurface({
      element: document.createElement('div'), surfaceId: 'review', acceptedVersions: ['1.0'],
      onAction: () => Effect.void,
      functionRpc: { rendererFunctions: { [CATALOG_ID]: { readCount: handler } } },
    });
    yield* host.apply(create);
    const request = rendererCall('no-surface');
    const { surfaceId: _surfaceId, ...unscoped } = request.callRendererFunction;
    expect(yield* host.apply({ ...request, callRendererFunction: unscoped })).toMatchObject({
      functionResponse: { rendererFunctionResponse: { value: null } },
    });
    expect(handler).toHaveBeenCalledWith({ args: { value: null } });
  })));
});

it('interrupts an in-flight renderer handler when the mount closes', async () => {
  await Effect.runPromise(Effect.gen(function* () {
    const started = yield* Deferred.make<void>();
    const stopped = yield* Deferred.make<void>();
    const caller = yield* Effect.scoped(Effect.gen(function* () {
      const host = yield* mountEffectSurface({
        element: document.createElement('div'), surfaceId: 'review', acceptedVersions: ['1.0'],
        onAction: () => Effect.void,
        functionRpc: { rendererFunctions: { [CATALOG_ID]: {
          readCount: () => Effect.gen(function* () {
            yield* Deferred.succeed(started, undefined);
            yield* Effect.never;
          }).pipe(Effect.ensuring(Effect.asVoid(Deferred.succeed(stopped, undefined)))),
        } } },
      });
      yield* host.apply(create);
      const fiber = yield* Effect.forkDetach(host.apply(rendererCall('closing')));
      yield* Deferred.await(started);
      return fiber;
    }));
    expect(yield* Fiber.await(caller)).toMatchObject({ _tag: 'Failure' });
    yield* Deferred.await(stopped).pipe(Effect.timeout(500));
  }));
});

it('times out a pending send and rejects the late agent response', async () => {
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const sent = yield* Deferred.make<A2UIAgentFunctionCall>();
    const host = yield* mountEffectSurface({
      element: document.createElement('div'), surfaceId: 'review', acceptedVersions: ['1.0'],
      onAction: () => Effect.void,
      functionRpc: {
        agentFunctions: { [CATALOG_ID]: ['getStatus'] },
        send: message => Effect.asVoid(Deferred.succeed(sent, message)),
        timeoutMs: 20,
      },
    });
    yield* host.apply(create);
    expect(yield* Effect.result(host.callAgent({ name: 'getStatus', args: {} }))).toMatchObject({
      _tag: 'Failure', failure: { code: 'TIMEOUT' },
    });
    const { callAgentFunction } = yield* Deferred.await(sent);
    expect(yield* host.apply({
      version: '1.0', agentFunctionResponse: { functionCallId: callAgentFunction.functionCallId, value: true },
    })).toMatchObject({ accepted: false });
  })));
});

it('rejects expanded handler data before serializing a shared object graph', async () => {
  const record = { text: 'a'.repeat(800) };
  const output = { records: Array.from({ length: 4 }, () => record) };
  const serialize = vi.fn(() => ({ records: output.records }));
  Object.defineProperty(output, 'toJSON', { value: serialize });
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const host = yield* mountEffectSurface({
      element: document.createElement('div'), surfaceId: 'review', acceptedVersions: ['1.0'],
      limits: { maxMessageBytes: 1_024 }, onAction: () => Effect.void,
      functionRpc: { rendererFunctions: { [CATALOG_ID]: { readCount: () => Effect.succeed(output) } } },
    });
    yield* host.apply(create);
    expect(yield* host.apply(rendererCall('oversize'))).toMatchObject({
      functionResponse: { rendererFunctionResponse: { error: { code: 'EXECUTION_ERROR' } } },
    });
    expect(serialize).not.toHaveBeenCalled();
  })));
});
