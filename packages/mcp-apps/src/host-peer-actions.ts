import { DEFAULT_GRANTED_CAPABILITIES } from './host.js';
import type { McpAppHostPeerCapability, McpAppHostPeerOptions } from './host-peer.js';
import {
  cloneJsonObject,
  isJsonObject,
  parseCallToolResult,
  parseHostActionResult,
  parseHostCapabilities,
  parseReadResourceResult,
  type JsonRpcRequest,
} from './protocol.js';
import { ProtocolError, RpcError, type HostCapabilities, type JsonObject } from './types.js';
import { normalizeContent, safeExternalUrl, validateToolName } from './wire-validation.js';

export const METHOD_NOT_FOUND = -32601;
export const INVALID_PARAMS = -32602;
export const INTERNAL_ERROR = -32603;
export const NOT_INITIALIZED = -32002;

function parseToolCall(params: JsonObject) {
  const name = validateToolName(params['name']);
  if (!Object.hasOwn(params, 'arguments')) return { name };
  const args = params['arguments'];
  if (!isJsonObject(args)) throw new ProtocolError('Tool arguments must be an object.');
  return { name, arguments: args };
}

function parseResourceRead(params: JsonObject) {
  const uri = params['uri'];
  if (typeof uri !== 'string' || uri.length === 0 || uri.length > 2_048) {
    throw new ProtocolError('Resource URI must be a bounded non-empty string.');
  }
  return { uri };
}

function parseOpenLink(params: JsonObject) {
  const url = params['url'];
  if (typeof url !== 'string') throw new ProtocolError('openLink requires an absolute URL.');
  return { url: safeExternalUrl(url) };
}

function parseParams<T>(parse: () => T): T {
  try {
    return parse();
  } catch {
    throw new RpcError(INVALID_PARAMS, 'Invalid host action parameters.');
  }
}

function runHandler<T>(handle: () => T | Promise<T>): Promise<T> {
  return new Promise<T>(resolve => { resolve(handle()); }).catch(() => {
    throw new RpcError(INTERNAL_ERROR, 'Host action failed.');
  });
}

/** Resolves the same grants for negotiation and dispatch. */
export function createHostPeerActions(options: McpAppHostPeerOptions) {
  const { callTool, readResource, openLink, message } = options.handlers ?? {};
  const limits = options.protocolLimits;
  const handleMessage = message?.handle;
  const modalities = parseHostCapabilities(cloneJsonObject({
    message: message?.modalities ?? { text: {} },
  }, limits))?.message;
  const granted: readonly McpAppHostPeerCapability[] = options.grantedCapabilities ?? DEFAULT_GRANTED_CAPABILITIES;
  function action<Method extends string>(method: Method, grant: McpAppHostPeerCapability, handler: unknown) {
    return { method, grant, available: Boolean(handler) && granted.includes(grant) };
  }

  const call = action('tools/call', 'invoke-host-tool', callTool);
  const read = action('resources/read', 'read-host-resource', readResource);
  const open = action('ui/open-link', 'open-external-link', openLink);
  const send = action('ui/message', 'send-host-message', handleMessage);
  const actions = [call, read, open, send];
  const byMethod = new Map<string, (typeof actions)[number]>(actions.map(entry => [entry.method, entry]));
  const capabilities: HostCapabilities = {
    ...(call.available && { serverTools: {} }),
    ...(read.available && { serverResources: {} }),
    ...(open.available && { openLinks: {} }),
    ...(send.available && modalities && { message: modalities }),
    ...(options.sandbox && { sandbox: options.sandbox }),
  };

  async function handle(request: JsonRpcRequest, signal: AbortSignal): Promise<JsonObject> {
    const { method, params = {} } = request;
    const entry = byMethod.get(method);
    if (!entry) throw new RpcError(METHOD_NOT_FOUND, 'Host method unavailable.');
    const audit = (outcome: 'blocked' | 'used') => {
      options.onAudit?.(Object.freeze({
        resourceUri: options.resourceUri,
        capability: entry.grant,
        outcome,
        requestId: String(request.id),
        atMs: Date.now(),
      }));
    };
    if (!entry.available) {
      await runHandler(() => { audit('blocked'); });
      throw new RpcError(-32000, 'Host capability unavailable.');
    }
    const invoke = <T>(handler: () => T | Promise<T>) => runHandler(() => {
      audit('used');
      signal.throwIfAborted();
      return handler();
    });
    switch (entry.method) {
      case 'tools/call': {
        const input = parseParams(() => parseToolCall(params));
        const result = cloneJsonObject(await invoke(() => callTool?.(input, { signal })), limits);
        parseCallToolResult(result);
        return result;
      }
      case 'resources/read': {
        const input = parseParams(() => parseResourceRead(params));
        const result = cloneJsonObject(await invoke(() => readResource?.(input, { signal })), limits);
        parseReadResourceResult(result);
        return result;
      }
      case 'ui/open-link': {
        const input = parseParams(() => parseOpenLink(params));
        const result = cloneJsonObject(await invoke(() => openLink?.(input, { signal })), limits);
        return parseHostActionResult(result);
      }
      case 'ui/message': {
        const content = parseParams(() => {
          if (params['role'] !== 'user' || !modalities) throw new ProtocolError('Expected a user message.');
          const blocks = params['content'];
          return normalizeContent(Array.isArray(blocks) ? blocks : [blocks], modalities, 'message', limits);
        });
        const result = cloneJsonObject(await invoke(() => handleMessage?.({ role: 'user', content }, { signal })), limits);
        return parseHostActionResult(result);
      }
    }
  }

  return { capabilities, handle };
}
