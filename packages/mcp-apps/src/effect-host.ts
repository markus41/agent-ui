import { Effect } from 'effect';
import { McpAppBridge, type BridgeOptions } from './bridge.js';
import { SandboxRelay, type SandboxRelayOptions } from './sandbox.js';

/** Destroy the bridge and reject pending requests on interruption, including during negotiation. */
export function connectMcpApp(options: BridgeOptions) {
  return Effect.acquireRelease(
    Effect.try(() => new McpAppBridge(options)),
    bridge => Effect.sync(() => bridge.destroy()),
  ).pipe(Effect.tap(bridge => Effect.tryPromise(() => bridge.connect())));
}

export function mountSandboxRelay(options: SandboxRelayOptions) {
  return Effect.acquireRelease(
    Effect.try(() => new SandboxRelay(options)),
    relay => Effect.sync(() => relay.destroy()),
  );
}
