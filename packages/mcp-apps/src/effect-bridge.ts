import { Data, Effect } from 'effect';
import type { FunctionN } from 'effect/Function';
import { McpAppBridge, type BridgeOptions } from './bridge.js';
import {
  CapabilityUnavailableError as BridgeCapabilityUnavailableError,
  DisconnectedError as BridgeDisconnectedError,
  ProtocolError as BridgeProtocolError,
  RequestTimeoutError as BridgeRequestTimeoutError,
  RpcError as BridgeRpcError,
  type JsonValue,
} from './types.js';

export class CapabilityUnavailableError extends Data.TaggedError('CapabilityUnavailableError')<{
  readonly capability: string;
  readonly message: string;
}> {}

export class DisconnectedError extends Data.TaggedError('DisconnectedError')<{
  readonly message: string;
}> {}

export class RequestTimeoutError extends Data.TaggedError('RequestTimeoutError')<{
  readonly method: string;
  readonly timeoutMs: number;
  readonly message: string;
}> {}

export class RpcError extends Data.TaggedError('RpcError')<{
  readonly code: number;
  readonly data: JsonValue | undefined;
  readonly message: string;
}> {}

export class ProtocolError extends Data.TaggedError('ProtocolError')<{
  readonly message: string;
  readonly cause: unknown;
}> {}

export type McpAppEffectError =
  | CapabilityUnavailableError
  | DisconnectedError
  | RequestTimeoutError
  | RpcError
  | ProtocolError;

export function toEffectError(cause: unknown): McpAppEffectError {
  if (cause instanceof BridgeCapabilityUnavailableError) {
    return new CapabilityUnavailableError({ capability: cause.capability, message: cause.message });
  }
  if (cause instanceof BridgeDisconnectedError) {
    return new DisconnectedError({ message: cause.message });
  }
  if (cause instanceof BridgeRequestTimeoutError) {
    const { method, timeoutMs, message } = cause;
    return new RequestTimeoutError({ method, timeoutMs, message });
  }
  if (cause instanceof BridgeRpcError) {
    const { code, data, message } = cause;
    return new RpcError({ code, data, message });
  }
  const message = cause instanceof BridgeProtocolError ? cause.message : 'MCP Apps bridge operation failed.';
  return new ProtocolError({ message, cause });
}

export function acquireMcpAppBridge(options: BridgeOptions) {
  return Effect.acquireRelease(
    Effect.try(() => new McpAppBridge(options)),
    (bridge) => Effect.sync(() => { bridge.destroy(); }),
  );
}

export function runBridgeRequest<A>(run: FunctionN<[signal: AbortSignal], Promise<A>>) {
  return Effect.tryPromise({ try: run, catch: toEffectError });
}

function runBridgeAction<A>(run: () => A) {
  return Effect.try({ try: run, catch: toEffectError });
}

export function bridgeActions(bridge: McpAppBridge) {
  return {
    callTool: (name: string, args?: Parameters<McpAppBridge['callTool']>[1]) =>
      runBridgeRequest((signal) => bridge.callTool(name, args, { signal })),
    readResource: (uri: string) =>
      runBridgeRequest((signal) => bridge.readResource(uri, { signal })),
    ping: () =>
      runBridgeRequest((signal) => bridge.ping({ signal })),
    openLink: (url: string) =>
      runBridgeRequest((signal) => bridge.openLink(url, { signal })),
    sendMessage: (content: Parameters<McpAppBridge['sendMessage']>[0]) =>
      runBridgeRequest((signal) => bridge.sendMessage(content, { signal })),
    updateModelContext: (update: Parameters<McpAppBridge['updateModelContext']>[0]) =>
      runBridgeRequest((signal) => bridge.updateModelContext(update, { signal })),
    downloadFile: (contents: Parameters<McpAppBridge['downloadFile']>[0]) =>
      runBridgeRequest((signal) => bridge.downloadFile(contents, { signal })),
    createSamplingMessage: (params: Parameters<McpAppBridge['createSamplingMessage']>[0]) =>
      runBridgeRequest((signal) => bridge.createSamplingMessage(params, { signal })),
    requestDisplayMode: (mode: Parameters<McpAppBridge['requestDisplayMode']>[0]) =>
      runBridgeRequest((signal) => bridge.requestDisplayMode(mode, { signal })),
    reportSize: (width: number, height: number) =>
      runBridgeAction(() => { bridge.reportSize(width, height); }),
    log: (...args: Parameters<McpAppBridge['log']>) =>
      runBridgeAction(() => { bridge.log(...args); }),
  };
}
