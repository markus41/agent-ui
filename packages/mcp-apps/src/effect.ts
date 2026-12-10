import { Context, Effect, Fiber, Layer, type Stream } from 'effect';
import type { BridgeOptions } from './bridge.js';
import {
  acquireMcpAppBridge,
  bridgeActions,
  runBridgeRequest,
  toEffectError,
  type McpAppEffectError,
} from './effect-bridge.js';
import { makeSurfaceState, type McpAppSurfaceSnapshot } from './effect-surface-state.js';
import type { InitializeResult } from './types.js';

export {
  CapabilityUnavailableError,
  DisconnectedError,
  ProtocolError,
  RequestTimeoutError,
  RpcError,
  type McpAppEffectError,
} from './effect-bridge.js';
export type { McpAppSurfaceSnapshot } from './effect-surface-state.js';

export type McpAppSurfaceService = ReturnType<typeof bridgeActions> & {
  /** Wait for the one host negotiation owned by this layer. */
  readonly initialized: Effect.Effect<InitializeResult, McpAppEffectError>;
  readonly current: Effect.Effect<McpAppSurfaceSnapshot>;
  /** Emits the current snapshot and keeps the latest update for slow subscribers. */
  readonly changes: Stream.Stream<McpAppSurfaceSnapshot>;
};

export class McpAppSurface extends Context.Service<McpAppSurface, McpAppSurfaceService>()(
  '@ahling_dev/agent-ui-mcp-apps/McpAppSurface',
) {
  /** Starts negotiation in scope so renderers can observe loading and offline. */
  static layer(options: BridgeOptions): Layer.Layer<McpAppSurface, McpAppEffectError> {
    return Layer.effect(McpAppSurface, Effect.gen(function* () {
      const state = yield* makeSurfaceState;
      const bridge = yield* acquireMcpAppBridge({
        ...options,
        onTeardown: (reason) => {
          state.offline(reason);
          return options.onTeardown?.(reason);
        },
      }).pipe(Effect.mapError(({ cause }) => toEffectError(cause)));
      state.observe(bridge);

      const connection = yield* runBridgeRequest(() => bridge.connect()).pipe(
        Effect.tapError((error) => Effect.sync(() => { state.offline(error.message); })),
        Effect.forkScoped,
      );
      return {
        ...bridgeActions(bridge),
        initialized: Fiber.join(connection),
        current: state.current,
        changes: state.changes,
      };
    }));
  }
}
