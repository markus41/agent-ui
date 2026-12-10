import {
  createAuditRecord,
  DEFAULT_GRANTED_CAPABILITIES,
  partitionCapabilities,
  type McpAppCapability,
} from './host.js';
import type { McpAppHostPeerOptions } from './host-peer.js';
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

const METHODS = {
  'tools/call': 'invoke-host-tool',
  'resources/read': 'read-host-resource',
  'ui/open-link': 'open-external-link',
  'ui/message': 'send-host-message',
} as const satisfies Record<string, McpAppCapability>;

type Action = keyof typeof METHODS;
type ActionState = { readonly [K in Action]: boolean };

function isAction(method: string): method is Action {
  return Object.hasOwn(METHODS, method);
}

function parseToolCall(params: JsonObject) {
  const name = validateToolName(params['name']);
  const args = params['arguments'];
  if (args === undefined) return { name };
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

async function runHandler<T>(handle: () => T | Promise<T>): Promise<T> {
  try {
    return await handle();
  } catch {
    throw new RpcError(INTERNAL_ERROR, 'Host action failed.');
  }
}

/** Resolves the same grants for negotiation and dispatch. */
export function createHostPeerActions(options: McpAppHostPeerOptions) {
  const { callTool, readResource, openLink, message } = options.handlers ?? {};
  const limits = options.protocolLimits;
  const handleMessage = message?.handle;
  const modalities = parseHostCapabilities(cloneJsonObject({
    message: message?.modalities ?? { text: {} },
  }, limits))?.message;
  const { granted } = partitionCapabilities(
    Object.values(METHODS),
    options.grantedCapabilities ?? DEFAULT_GRANTED_CAPABILITIES,
  );
  const allowed: ActionState = {
    'tools/call': Boolean(callTool) && granted.includes(METHODS['tools/call']),
    'resources/read': Boolean(readResource) && granted.includes(METHODS['resources/read']),
    'ui/open-link': Boolean(openLink) && granted.includes(METHODS['ui/open-link']),
    'ui/message': Boolean(handleMessage) && granted.includes(METHODS['ui/message']),
  };
  const capabilities: HostCapabilities = {
    ...(allowed['tools/call'] && { serverTools: {} }),
    ...(allowed['resources/read'] && { serverResources: {} }),
    ...(allowed['ui/open-link'] && { openLinks: {} }),
    ...(allowed['ui/message'] && modalities && { message: modalities }),
    ...(options.sandbox && { sandbox: options.sandbox }),
  };

  async function handle(request: JsonRpcRequest, signal: AbortSignal): Promise<JsonObject> {
    const { method, params = {} } = request;
    if (!isAction(method)) throw new RpcError(METHOD_NOT_FOUND, 'Host method unavailable.');
    const audit = (outcome: 'blocked' | 'used') => {
      options.onAudit?.(createAuditRecord({
        resourceUri: options.resourceUri,
        capability: METHODS[method],
        outcome,
        requestId: String(request.id),
        atMs: Date.now(),
      }));
    };
    if (!allowed[method]) {
      await runHandler(() => audit('blocked'));
      throw new RpcError(-32000, 'Host capability unavailable.');
    }
    const invoke = <T>(handler: () => T | Promise<T>) => runHandler(() => {
      audit('used');
      signal.throwIfAborted();
      return handler();
    });
    switch (method) {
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
