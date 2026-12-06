import {
  DEFAULT_PROTOCOL_LIMITS,
  parseJsonRpcMessage,
  type JsonRpcMessage,
  type ProtocolLimits,
} from './protocol.js';
import { validatePermissions, validateResourceCsp } from './server.js';
import {
  ProtocolError,
  type ResourceCsp,
  type SandboxPermissions,
} from './types.js';
import type { MessageEventLike, MessageEventSource, PostMessageTarget } from './bridge.js';

/** Mirrors the private helper of the same name in ./server.ts. */
function assertBoundedString(value: unknown, name: string, maximum = 2_000_000): asserts value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > maximum) {
    throw new ProtocolError(`${name} must be a non-empty string no longer than ${maximum} characters.`);
  }
}

/** Mirrors the private helper of the same name in ./server.ts. */
function assertHtml5Document(value: string): void {
  if (!/<(?:!doctype\s+html|html)(?:\s|>)/iu.test(value.slice(0, 1_024))) {
    throw new ProtocolError('Sandbox resource must be an HTML5 document.');
  }
}

/**
 * Web-host "Sandbox proxy" messages (stable spec, "Sandbox proxy" section,
 * rules 3-5). Reserved for the Host <-> Sandbox-proxy handshake that precedes
 * loading the View's raw HTML into the inner iframe; never forwarded onward
 * to the View itself (see {@link SandboxRelay}).
 */
export const SANDBOX_PROXY_READY_METHOD = 'ui/notifications/sandbox-proxy-ready' as const;
export const SANDBOX_RESOURCE_READY_METHOD = 'ui/notifications/sandbox-resource-ready' as const;

export type CreateSandboxResourceReadyOptions = {
  readonly html: string;
  readonly csp?: ResourceCsp;
  readonly permissions?: SandboxPermissions;
  /** Optional override for the inner iframe's `sandbox` attribute. */
  readonly sandbox?: string;
};

export type SandboxResourceReadyParams = {
  readonly html: string;
  readonly csp?: ResourceCsp;
  readonly permissions?: SandboxPermissions;
  readonly sandbox?: string;
};

export type SandboxResourceReadyNotification = {
  readonly jsonrpc: '2.0';
  readonly method: typeof SANDBOX_RESOURCE_READY_METHOD;
  readonly params: SandboxResourceReadyParams;
};

/** Standard HTML `iframe[sandbox]` tokens accepted in a `sandbox` override. */
const SANDBOX_ATTRIBUTE_TOKENS = new Set([
  'allow-downloads',
  'allow-forms',
  'allow-modals',
  'allow-orientation-lock',
  'allow-pointer-lock',
  'allow-popups',
  'allow-popups-to-escape-sandbox',
  'allow-presentation',
  'allow-same-origin',
  'allow-scripts',
  'allow-storage-access-by-user-activation',
  'allow-top-navigation',
  'allow-top-navigation-by-user-activation',
  'allow-top-navigation-to-custom-protocols',
]);

function validateSandboxAttribute(value: unknown): string {
  assertBoundedString(value, 'Sandbox iframe attribute override', 512);
  const tokens = value.split(/\s+/u);
  if (tokens.length > SANDBOX_ATTRIBUTE_TOKENS.size || new Set(tokens).size !== tokens.length) {
    throw new ProtocolError('Sandbox iframe attribute override contains a duplicate token.');
  }
  if (tokens.some((token) => !SANDBOX_ATTRIBUTE_TOKENS.has(token))) {
    throw new ProtocolError('Sandbox iframe attribute override contains an unrecognized token.');
  }
  return value;
}

/**
 * Build the `ui/notifications/sandbox-resource-ready` notification a web
 * Host sends to its Sandbox proxy once the proxy is ready (stable spec rule
 * 4), applying the same validation `./server.js` applies to `createUiResource`:
 * bounded strings, an HTML5-document check on `html`, and the shared CSP and
 * sandbox-permission validators.
 */
export function createSandboxResourceReadyNotification(
  options: CreateSandboxResourceReadyOptions,
): SandboxResourceReadyNotification {
  assertBoundedString(options.html, 'Sandbox resource HTML');
  assertHtml5Document(options.html);
  const params: {
    html: string;
    csp?: ResourceCsp;
    permissions?: SandboxPermissions;
    sandbox?: string;
  } = { html: options.html };
  if (options.csp !== undefined) params.csp = validateResourceCsp(options.csp);
  if (options.permissions !== undefined) params.permissions = validatePermissions(options.permissions);
  if (options.sandbox !== undefined) params.sandbox = validateSandboxAttribute(options.sandbox);
  return { jsonrpc: '2.0', method: SANDBOX_RESOURCE_READY_METHOD, params };
}

/**
 * Parse a `ui/notifications/sandbox-proxy-ready` notification (Sandbox proxy
 * -> Host, stable spec rule 3). Returns `null` for anything malformed rather
 * than throwing, matching every other `parse*` helper in this package.
 */
export function parseSandboxProxyReady(raw: unknown, limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS): Record<string, never> | null {
  const message = parseJsonRpcMessage(raw, limits);
  if (!message || message.kind !== 'notification' || message.method !== SANDBOX_PROXY_READY_METHOD) return null;
  if (message.params !== undefined && Object.keys(message.params).length > 0) return null;
  return {};
}

/**
 * Parse a `ui/notifications/sandbox-resource-ready` notification (Host ->
 * Sandbox proxy, stable spec rule 4), re-validating every field with the
 * same rules {@link createSandboxResourceReadyNotification} enforces.
 * Returns `null` for anything malformed rather than throwing.
 */
export function parseSandboxResourceReady(
  raw: unknown,
  limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS,
): SandboxResourceReadyParams | null {
  const message = parseJsonRpcMessage(raw, limits);
  if (!message || message.kind !== 'notification' || message.method !== SANDBOX_RESOURCE_READY_METHOD) return null;
  const params = message.params;
  if (!params || typeof params['html'] !== 'string') return null;
  try {
    const notification = createSandboxResourceReadyNotification({
      html: params['html'],
      ...(params['csp'] === undefined ? {} : { csp: params['csp'] as ResourceCsp }),
      ...(params['permissions'] === undefined ? {} : { permissions: params['permissions'] as SandboxPermissions }),
      ...(params['sandbox'] === undefined ? {} : { sandbox: params['sandbox'] as unknown as string }),
    });
    return notification.params;
  } catch {
    return null;
  }
}

const SANDBOX_METHOD_PREFIX = 'ui/notifications/sandbox-';

export type SandboxRelaySide = {
  readonly target: PostMessageTarget;
  readonly source: MessageEventSource;
  /** Defaults to target; every inbound MessageEvent.source must match exactly. */
  readonly expectedSource?: unknown;
  readonly allowedOrigins?: readonly string[] | ((origin: string) => boolean);
  /** `*` is required when the counterparty's origin is unknown. */
  readonly targetOrigin?: string;
};

export type SandboxRelayProtocolErrorEvent = {
  readonly error: Error;
  readonly raw?: unknown;
};

export type SandboxRelayOptions = {
  readonly host: SandboxRelaySide;
  readonly view: SandboxRelaySide;
  /**
   * Reports every message this relay could not authenticate, parse, or
   * forward — including a Host request/notification dropped under the
   * pre-initialization policy documented on {@link SandboxRelay}.
   */
  readonly onProtocolError?: (event: SandboxRelayProtocolErrorEvent) => void;
  readonly protocolLimits?: ProtocolLimits;
};

function validateTargetOrigin(value: string | undefined): string {
  const targetOrigin = value ?? '*';
  if (targetOrigin === '*') return targetOrigin;
  let origin: URL;
  try {
    origin = new URL(targetOrigin);
  } catch (error) {
    throw new ProtocolError('targetOrigin must be * or a valid origin.', { cause: error });
  }
  if (origin.origin !== targetOrigin) {
    throw new ProtocolError('targetOrigin must not contain a path, query, or fragment.');
  }
  return targetOrigin;
}

function toWirePayload(message: JsonRpcMessage): unknown {
  switch (message.kind) {
    case 'request': {
      const payload: Record<string, unknown> = { jsonrpc: '2.0', id: message.id, method: message.method };
      if (message.params !== undefined) payload['params'] = message.params;
      return payload;
    }
    case 'notification': {
      const payload: Record<string, unknown> = { jsonrpc: '2.0', method: message.method };
      if (message.params !== undefined) payload['params'] = message.params;
      return payload;
    }
    case 'success':
      return { jsonrpc: '2.0', id: message.id, result: message.result };
    case 'failure': {
      const error: Record<string, unknown> = { code: message.error.code, message: message.error.message };
      if (message.error.data !== undefined) error['data'] = message.error.data;
      return { jsonrpc: '2.0', id: message.id, error };
    }
  }
}

/**
 * Transport-agnostic "Sandbox proxy" relay for web hosts (stable spec,
 * "Sandbox proxy" section, rule 6). It sits between a Host-side transport and
 * a View-side transport and forwards every JSON-RPC message whose method
 * does not start with `ui/notifications/sandbox-` in both directions;
 * messages with that prefix are the Host/proxy handshake (see
 * {@link createSandboxResourceReadyNotification}, {@link parseSandboxProxyReady},
 * and {@link parseSandboxResourceReady}) and are never forwarded to the View.
 *
 * Each inbound event is authenticated by exact `MessageEvent.source` identity
 * (and an optional `allowedOrigins` policy), the same scheme `McpAppBridge`
 * applies.
 *
 * Rule 6 puts two obligations on two parties: the Sandbox "MUST forward
 * messages sent by the Host to the View, and vice versa", and the Host
 * "MUST NOT send any request or notification to the View before it receives
 * an `initialized` notification." The forwarding MUST is this relay's own,
 * so a Host request or notification that arrives before the View's
 * `ui/notifications/initialized` has passed through is still forwarded —
 * dropping it would swallow `ui/resource-teardown`, which the Host must send
 * unconditionally and waits on. The Host's violation is surfaced instead:
 * every such early message is reported through `onProtocolError` (with the
 * raw payload) as it goes by, so a host implementer sees the ordering bug
 * without the relay taking sides on how the View copes with it.
 *
 * This class owns no DOM and no iframe: it only wires two message-event
 * sources to two postMessage targets, using the same abstractions
 * `McpAppBridge` uses, so it can be driven by real windows or by test
 * doubles alike.
 */
export class SandboxRelay {
  readonly #options: SandboxRelayOptions;
  readonly #hostTargetOrigin: string;
  readonly #viewTargetOrigin: string;
  readonly #hostExpectedSource: unknown;
  readonly #viewExpectedSource: unknown;
  readonly #hostHandler: (event: MessageEventLike) => void;
  readonly #viewHandler: (event: MessageEventLike) => void;
  #attached = false;
  #viewInitialized = false;

  constructor(options: SandboxRelayOptions) {
    this.#options = options;
    this.#hostTargetOrigin = validateTargetOrigin(options.host.targetOrigin);
    this.#viewTargetOrigin = validateTargetOrigin(options.view.targetOrigin);
    this.#hostExpectedSource =
      options.host.expectedSource === undefined ? options.host.target : options.host.expectedSource;
    this.#viewExpectedSource =
      options.view.expectedSource === undefined ? options.view.target : options.view.expectedSource;
    this.#hostHandler = (event) => this.#receive('host', event);
    this.#viewHandler = (event) => this.#receive('view', event);
    this.#options.host.source.addEventListener('message', this.#hostHandler);
    this.#options.view.source.addEventListener('message', this.#viewHandler);
    this.#attached = true;
  }

  /** True once the View's `ui/notifications/initialized` has passed through. */
  get viewInitialized(): boolean {
    return this.#viewInitialized;
  }

  /** Stops relaying and detaches from both sides. Safe to call more than once. */
  destroy(): void {
    if (!this.#attached) return;
    this.#options.host.source.removeEventListener('message', this.#hostHandler);
    this.#options.view.source.removeEventListener('message', this.#viewHandler);
    this.#attached = false;
  }

  #originAllowed(side: SandboxRelaySide, origin: string): boolean {
    const allowed = side.allowedOrigins;
    if (allowed === undefined) return true;
    try {
      return typeof allowed === 'function' ? allowed(origin) : allowed.includes(origin);
    } catch {
      return false;
    }
  }

  #receive(from: 'host' | 'view', event: MessageEventLike): void {
    if (!this.#attached) return;
    const side = from === 'host' ? this.#options.host : this.#options.view;
    const expectedSource = from === 'host' ? this.#hostExpectedSource : this.#viewExpectedSource;
    const label = from === 'host' ? 'Host' : 'View';
    let data: unknown;
    try {
      if (event.source !== expectedSource || !this.#originAllowed(side, event.origin)) return;
      data = event.data;
    } catch (error) {
      this.#reportProtocolError(new ProtocolError(`${label} MessageEvent could not be authenticated.`, { cause: error }));
      return;
    }
    const message = parseJsonRpcMessage(data, this.#options.protocolLimits);
    if (!message) {
      this.#reportProtocolError(new ProtocolError(`${label} sent malformed JSON-RPC.`), data);
      return;
    }
    const hasMethod = message.kind === 'request' || message.kind === 'notification';
    if (hasMethod && message.method.startsWith(SANDBOX_METHOD_PREFIX)) {
      // Terminates at the proxy — never forwarded to the other side.
      return;
    }
    if (from === 'view' && message.kind === 'notification' && message.method === 'ui/notifications/initialized') {
      this.#viewInitialized = true;
    }
    if (from === 'host' && hasMethod && !this.#viewInitialized) {
      // Reported, never withheld: forwarding is the relay's own MUST.
      this.#reportProtocolError(
        new ProtocolError(`Host sent ${message.method} to the View before it initialized.`),
        data,
      );
    }
    this.#forward(from === 'host' ? 'view' : 'host', message);
  }

  #forward(to: 'host' | 'view', message: JsonRpcMessage): void {
    const side = to === 'host' ? this.#options.host : this.#options.view;
    const targetOrigin = to === 'host' ? this.#hostTargetOrigin : this.#viewTargetOrigin;
    side.target.postMessage(toWirePayload(message), targetOrigin);
  }

  #reportProtocolError(error: Error, raw?: unknown): void {
    this.#options.onProtocolError?.(raw === undefined ? { error } : { error, raw });
  }
}
