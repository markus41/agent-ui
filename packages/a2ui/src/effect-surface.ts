import { CATALOG_ID } from '@ahling_dev/agent-ui-core';
import { Data, Effect, type Scope } from 'effect';
import { apply, createSurface, dispose, surfaceRevision, surfaceSnapshot, type SurfaceOptions } from './browser/runtime.js';
import type { A2UIActionEnvelope } from './protocol.js';
import type { SurfaceApplyResult, SurfaceLimits } from './browser/runtime.js';
import { createFunctionRpc, isFunctionRpc } from './function-rpc.js';
import type { A2UIFunctionRpcOptions, A2UIFunctionRpcError, A2UIRendererFunctionResponse } from './function-rpc.js';

export type { SurfaceApplyResult, SurfaceLimits } from './browser/runtime.js';
export { A2UIFunctionRpcError } from './function-rpc.js';
export type { A2UIAgentFunctionCall, A2UIFunctionRpcOptions, A2UIRendererFunctionResponse } from './function-rpc.js';

const defaultLimits: SurfaceLimits = {
  maxMessageBytes: 1_048_576,
  maxMessageDepth: 64,
  maxMessageValues: 100_000,
  maxComponents: 1_000,
  maxTreeDepth: 64,
  maxRetainedValues: 1_000_000,
  maxRetainedStringBytes: 8_388_608,
};

export class SurfaceError extends Data.TaggedError('SurfaceError')<{
  readonly operation: 'mount' | 'apply' | 'decode';
  readonly cause: unknown;
}> {}

export type EffectSurfaceOptions = Pick<SurfaceOptions, 'surfaceId'> &
  Partial<Pick<SurfaceOptions, 'acceptedVersions' | 'allowedActions' | 'catalogId' | 'catalogs'>> & {
    readonly element: HTMLElement;
    readonly limits?: Partial<SurfaceLimits>;
    readonly functionRpc?: A2UIFunctionRpcOptions;
    readonly onAction: (action: A2UIActionEnvelope) => Effect.Effect<unknown, unknown>;
  };

export type EffectSurface = {
  readonly apply: (message: unknown) => Effect.Effect<EffectSurfaceApplyResult, SurfaceError>;
  readonly applyJson: (json: string) => Effect.Effect<EffectSurfaceApplyResult, SurfaceError>;
  readonly callAgent: (input: {
    readonly catalogId?: string;
    readonly name: string;
    readonly args: Readonly<Record<string, unknown>>;
  }) => Effect.Effect<unknown, A2UIFunctionRpcError>;
};

export type EffectSurfaceApplyResult = SurfaceApplyResult & {
  readonly functionResponse?: A2UIRendererFunctionResponse;
};

function resolveLimits(overrides: Partial<SurfaceLimits> | undefined): SurfaceLimits {
  const limits = { ...defaultLimits, ...overrides };
  for (const [name, limit] of Object.entries(limits)) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError(`Invalid surface limit: ${name}`);
  }
  return limits;
}

function decodeJson(json: string, maxBytes: number): unknown {
  if (json.length > maxBytes || new TextEncoder().encode(json).byteLength > maxBytes) {
    throw new RangeError(`A2UI message exceeds ${maxBytes} UTF-8 bytes`);
  }
  return JSON.parse(json);
}

function whileMounted<A, E>(effect: Effect.Effect<A, E>, lifetime: AbortSignal): Effect.Effect<A, E> {
  return Effect.callback((resume, signal) => {
    if (lifetime.aborted) {
      resume(Effect.interrupt);
      return;
    }
    const exit = Effect.runPromiseExit(effect, { signal: AbortSignal.any([lifetime, signal]) });
    void exit.then(result => resume(lifetime.aborted ? Effect.interrupt : result));
    return Effect.promise(() => exit).pipe(Effect.asVoid);
  });
}

export function mountEffectSurface(
  options: EffectSurfaceOptions,
): Effect.Effect<EffectSurface, SurfaceError, Scope.Scope> {
  return Effect.acquireRelease(
    Effect.try({
      try: () => {
        const { element, surfaceId, onAction, acceptedVersions = ['v0.9', 'v0.9.1'] } = options;
        const limits = resolveLimits(options.limits);
        const lifetime = new AbortController();
        const catalogId = options.catalogId ?? CATALOG_ID;
        const rpc = createFunctionRpc(options.functionRpc ?? {}, {
          surfaceId,
          surface: () => surfaceSnapshot(element),
          catalogIds: new Set(options.catalogs === undefined ? [catalogId] : Object.keys(options.catalogs)),
          limits,
          lifetime: lifetime.signal,
          enabled: options.functionRpc !== undefined && acceptedVersions.includes('1.0'),
        });
        createSurface(element, {
          catalogId,
          ...(options.catalogs === undefined ? {} : { catalogs: options.catalogs }),
          surfaceId,
          acceptedVersions: [...acceptedVersions],
          allowedActions: [...(options.allowedActions ?? [])],
          limits,
        }, (action) => Effect.runPromise(
          Effect.suspend(() => onAction(action)),
          { signal: lifetime.signal },
        ));
        return { element, lifetime, limits, rpc };
      },
      catch: (cause) => new SurfaceError({ operation: 'mount', cause }),
    }),
    ({ element, lifetime, rpc }) => Effect.sync(() => {
      lifetime.abort();
      rpc.cancel();
      dispose(element);
    }),
  ).pipe(
    Effect.map(({ element, lifetime, limits, rpc }): EffectSurface => {
      let renderable = false;
      const applySurfaceMessage = (message: unknown) => Effect.try({
        try: () => {
          lifetime.signal.throwIfAborted();
          const result = apply(element, message);
          renderable = result.renderable;
          if (!surfaceSnapshot(element)) rpc.cancel();
          return result;
        },
        catch: (cause) => new SurfaceError({ operation: 'apply', cause }),
      });
      const applyMessage = (message: unknown): Effect.Effect<EffectSurfaceApplyResult, SurfaceError> =>
        Effect.suspend(() => isFunctionRpc(message)
          ? whileMounted(rpc.apply(message), lifetime.signal).pipe(Effect.map((result): EffectSurfaceApplyResult => ({
              accepted: result.kind === 'accepted',
              revision: surfaceRevision(element),
              renderable,
              errors: result.kind === 'rejected'
                ? [{ code: 'INVALID_MESSAGE', path: '/', message: result.message }]
                : [],
              ...(result.kind === 'accepted' && result.response ? { functionResponse: result.response } : {}),
            })))
          : applySurfaceMessage(message));

      return {
        apply: applyMessage,
        callAgent: (input) => whileMounted(rpc.callAgent(input), lifetime.signal),
        applyJson: (json) => Effect.try({
          try: () => decodeJson(json, limits.maxMessageBytes),
          catch: (cause) => new SurfaceError({ operation: 'decode', cause }),
        }).pipe(Effect.flatMap(applyMessage)),
      };
    }),
  );
}
