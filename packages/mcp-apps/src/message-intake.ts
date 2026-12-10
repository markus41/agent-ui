import type { BridgeOptions, MessageEventLike } from './bridge.js';
import { parseJsonRpcMessage, type JsonRpcMessage, type ProtocolLimits } from './protocol.js';

type OriginPolicy = string | NonNullable<BridgeOptions['allowedOrigins']>;

type IntakeResult =
  | { readonly kind: 'ignored' }
  | { readonly kind: 'unreadable'; readonly cause: unknown }
  | { readonly kind: 'malformed'; readonly data: unknown }
  | { readonly kind: 'accepted'; readonly data: unknown; readonly message: JsonRpcMessage };

function acceptsOrigin(policy: OriginPolicy | undefined, origin: string): boolean {
  if (policy === undefined) return true;
  if (typeof policy === 'string') return origin === policy;
  try {
    return typeof policy === 'function' ? policy(origin) : policy.includes(origin);
  } catch {
    return false;
  }
}

export function readMcpMessage(
  event: MessageEventLike,
  expectedSource: unknown,
  originPolicy: OriginPolicy | undefined,
  limits: ProtocolLimits | undefined,
): IntakeResult {
  let data: unknown;
  try {
    if (event.source !== expectedSource || !acceptsOrigin(originPolicy, event.origin)) {
      return { kind: 'ignored' };
    }
    data = event.data;
  } catch (cause) {
    return { kind: 'unreadable', cause };
  }

  const message = parseJsonRpcMessage(data, limits);
  return message ? { kind: 'accepted', data, message } : { kind: 'malformed', data };
}
