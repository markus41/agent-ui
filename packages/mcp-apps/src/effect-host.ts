import { Effect } from 'effect';
import { McpAppBridge, type BridgeOptions } from './bridge.js';
import { McpAppHostPeer, type McpAppHostPeerOptions } from './host-peer.js';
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

/** Attach before loading the view. Scope release detaches and aborts handlers. */
export function mountMcpAppHostPeer(options: McpAppHostPeerOptions) {
  return Effect.acquireRelease(
    Effect.try(() => new McpAppHostPeer(options)),
    peer => Effect.sync(() => peer.destroy()),
  );
}
