import { Effect, PubSub, Stream } from 'effect';
import type { McpAppBridge } from './bridge.js';
import { isEmptyToolResult } from './protocol.js';
import type { AppEventMap, CallToolResult, DisplayMode, HostContext } from './types.js';

type ToolInput = AppEventMap['toolInput'];

type SurfaceActivity =
  | { readonly state: 'loading' | 'streaming'; readonly toolInput?: ToolInput }
  | {
    readonly state: 'ready' | 'error';
    readonly toolInput: ToolInput | undefined;
    readonly toolResult: CallToolResult;
  }
  | { readonly state: 'empty'; readonly reason?: string }
  | { readonly state: 'offline'; readonly reason: string };

export type McpAppSurfaceSnapshot = SurfaceActivity & {
  readonly displayMode: DisplayMode;
  readonly availableDisplayModes: readonly DisplayMode[];
  readonly safeAreaInsets: HostContext['safeAreaInsets'];
  readonly containerDimensions: HostContext['containerDimensions'];
  readonly hostContext: HostContext | undefined;
};

function hostFields(hostContext?: HostContext) {
  return {
    hostContext,
    displayMode: hostContext?.displayMode ?? 'inline',
    availableDisplayModes: hostContext?.availableDisplayModes ?? [],
    safeAreaInsets: hostContext?.safeAreaInsets,
    containerDimensions: hostContext?.containerDimensions,
  };
}

function resultActivity(result: CallToolResult, previous: SurfaceActivity): SurfaceActivity {
  if (isEmptyToolResult(result)) return { state: 'empty' };
  return {
    state: result.isError ? 'error' : 'ready',
    toolInput: 'toolInput' in previous ? previous.toolInput : undefined,
    toolResult: result,
  };
}

export const makeSurfaceState = Effect.gen(function* () {
  const updates = yield* Effect.acquireRelease(
    PubSub.sliding<McpAppSurfaceSnapshot>({ capacity: 1, replay: 1 }),
    PubSub.shutdown,
  );
  let activity: SurfaceActivity = { state: 'loading' };
  let context: HostContext | undefined;
  let snapshot: McpAppSurfaceSnapshot = { ...activity, ...hostFields() };
  yield* PubSub.publish(updates, snapshot);

  // Bridge callbacks run synchronously. Update the read and the stream together.
  function publish() {
    snapshot = { ...activity, ...hostFields(context) };
    Effect.runSync(PubSub.publish(updates, snapshot));
  }

  function setActivity(next: SurfaceActivity) {
    activity = next;
    publish();
  }

  function observe(bridge: McpAppBridge) {
    bridge.on('hostContextChanged', (next) => {
      context = next;
      publish();
    });
    bridge.on('toolInputPartial', (toolInput) => { setActivity({ state: 'streaming', toolInput }); });
    bridge.on('toolInput', (toolInput) => { setActivity({ state: 'loading', toolInput }); });
    bridge.on('toolResult', (result) => { setActivity(resultActivity(result, activity)); });
    bridge.on('toolCancelled', ({ reason }) => {
      setActivity(reason === undefined ? { state: 'empty' } : { state: 'empty', reason });
    });
  }

  return {
    observe,
    offline: (reason: string) => {
      context = undefined;
      setActivity({ state: 'offline', reason });
    },
    current: Effect.sync(() => snapshot),
    changes: Stream.fromPubSub(updates),
  };
});
