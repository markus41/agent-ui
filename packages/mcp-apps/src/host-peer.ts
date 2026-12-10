import type { FunctionN } from 'effect/Function';
import type { MessageEventLike, MessageEventSource, PostMessageTarget } from './bridge.js';
import { readMcpMessage } from './message-intake.js';
import type { McpAppAuditRecord, McpAppCapability } from './host.js';
import {
  createHostPeerActions,
  INTERNAL_ERROR,
  INVALID_PARAMS,
  NOT_INITIALIZED,
} from './host-peer-actions.js';
import {
  cloneJsonObject,
  isJsonObject,
  mergeHostContext,
  parseCallToolResult,
  parseDisplayMode,
  parseHostContext,
  type JsonRpcRequest,
  type ProtocolLimits,
} from './protocol.js';
import { validateUiUri } from './server.js';
import {
  DisconnectedError,
  MCP_APPS_PROTOCOL_VERSION,
  ProtocolError,
  RequestTimeoutError,
  RpcError,
  type AppInfo,
  type ContentBlock,
  type DisplayMode,
  type HostActionResult,
  type HostCapabilities,
  type HostContext,
  type JsonObject,
  type RequestId,
  type SupportedContentBlockModalities,
} from './types.js';
import { assertTimeout, safeExternalUrl } from './wire-validation.js';

type HostHandler<Params, Result> = FunctionN<
  [params: Params, context: { readonly signal: AbortSignal }],
  Result | Promise<Result>
>;

export type McpAppHostHandlers = {
  /** The peer validates the MCP client result before it crosses into the view. */
  readonly callTool?: HostHandler<{ readonly name: string; readonly arguments?: JsonObject }, unknown>;
  /** The peer validates the MCP client result before it crosses into the view. */
  readonly readResource?: HostHandler<{ readonly uri: string }, unknown>;
  readonly openLink?: HostHandler<{ readonly url: string }, HostActionResult>;
  readonly message?: {
    /** Defaults to text. Other modalities must be enabled explicitly. */
    readonly modalities?: SupportedContentBlockModalities;
    readonly handle: HostHandler<{ readonly role: 'user'; readonly content: readonly ContentBlock[] }, HostActionResult>;
  };
  /** Returns the mode the host actually applied, including when it declines a change. */
  readonly requestDisplayMode?: HostHandler<{ readonly mode: DisplayMode }, DisplayMode>;
  readonly sizeChanged?: FunctionN<[size: { readonly width?: number; readonly height?: number }], void>;
};

export type McpAppHostPeerCapability = McpAppCapability | 'read-host-resource' | 'send-host-message';

export type McpAppHostPeerAuditRecord = Omit<McpAppAuditRecord, 'capability'> & {
  readonly capability: McpAppHostPeerCapability;
};

export type McpAppHostPeerOptions = {
  /** The WindowProxy for the sandbox proxy iframe. Also authenticates the sender. */
  readonly target: PostMessageTarget;
  readonly source: MessageEventSource;
  /** The exact HTTP(S) origin of the sandbox proxy, used in both directions. */
  readonly targetOrigin: string;
  readonly resourceUri: string;
  readonly hostInfo: AppInfo;
  readonly hostContext?: HostContext;
  /** The policy already applied by the host and relay. */
  readonly sandbox?: HostCapabilities['sandbox'];
  /** Fixed for this peer's lifetime. Destroy the peer when a grant is revoked. */
  readonly grantedCapabilities?: readonly McpAppHostPeerCapability[];
  readonly handlers?: McpAppHostHandlers;
  readonly onAudit?: FunctionN<[record: McpAppHostPeerAuditRecord], void>;
  readonly protocolLimits?: ProtocolLimits;
  /** Bounds the initialization wait and the teardown acknowledgement. Defaults to 15 seconds. */
  readonly requestTimeoutMs?: number;
};

type Phase = 'waiting' | 'initializing' | 'ready' | 'tearing-down' | 'destroyed';
type ToolPhase = 'pending' | 'input' | 'finished';

const TEARDOWN_ID = 'host-teardown';
const MAX_ACTIVE_REQUESTS = 16;

function pendingReply() {
  let resolve!: () => void;
  let reject!: FunctionN<[reason: unknown], void>;
  const promise = new Promise<void>((accept, refuse) => {
    resolve = accept;
    reject = refuse;
  });
  return { promise, resolve, reject };
}

function exactOrigin(value: string): string {
  const origin = safeExternalUrl(value);
  if (new URL(origin).origin !== value) throw new ProtocolError('targetOrigin requires a bare HTTP(S) origin.');
  return value;
}

function appDisplayModes(params: JsonObject | undefined): readonly DisplayMode[] {
  const info = params?.['appInfo'];
  const capabilities = params?.['appCapabilities'];
  const version = params?.['protocolVersion'];
  if (!isJsonObject(info) || !isJsonObject(capabilities) || typeof version !== 'string' || !version) {
    throw new RpcError(INVALID_PARAMS, 'Expected app info, capabilities, and protocol version.');
  }
  for (const value of [info['name'], info['version']]) {
    if (typeof value !== 'string' || !value) throw new RpcError(INVALID_PARAMS, 'Invalid app info.');
  }
  if (!Object.hasOwn(capabilities, 'availableDisplayModes')) return ['inline'];
  const modes = capabilities['availableDisplayModes'];
  if (!Array.isArray(modes)) throw new RpcError(INVALID_PARAMS, 'Invalid app display modes.');
  return modes.map(parseDisplayMode).filter((mode): mode is DisplayMode => mode !== undefined);
}

function sizeFromParams(params: JsonObject = {}) {
  const width = params['width'];
  const height = params['height'];
  const size: { width?: number; height?: number } = {};
  if (typeof width === 'number' && width >= 0) size.width = width;
  if (typeof height === 'number' && height >= 0) size.height = height;
  return size;
}

/** A single host session over the outer side of a SandboxRelay. */
export class McpAppHostPeer {
  readonly #options: McpAppHostPeerOptions;
  readonly #origin: string;
  readonly #timeoutMs: number;
  readonly #actions: ReturnType<typeof createHostPeerActions>;
  readonly #initializeResponse: JsonObject;
  readonly #lifetime = new AbortController();
  readonly #ready = pendingReply();
  readonly #active = new Map<RequestId, AbortController | undefined>();
  readonly #receive = (event: MessageEventLike) => { this.#receiveEvent(event); };
  #phase: Phase = 'waiting';
  #toolPhase: ToolPhase = 'pending';
  #context: HostContext;
  #appModes: readonly DisplayMode[] = ['inline'];
  #changingMode = false;
  #readyTimer: ReturnType<typeof setTimeout> | undefined;
  #teardownTimer: ReturnType<typeof setTimeout> | undefined;
  #teardownReply: ReturnType<typeof pendingReply> | undefined;
  #teardownPromise: Promise<void> | undefined;

  constructor(options: McpAppHostPeerOptions) {
    validateUiUri(options.resourceUri);
    this.#options = {
      ...options,
      handlers: { ...options.handlers },
      ...(options.grantedCapabilities && { grantedCapabilities: [...options.grantedCapabilities] }),
    };
    this.#origin = exactOrigin(options.targetOrigin);
    this.#timeoutMs = assertTimeout(options.requestTimeoutMs, 15_000);
    this.#actions = createHostPeerActions(this.#options);
    this.#context = { displayMode: 'inline', ...this.#parseContext(options.hostContext ?? {}) };
    this.#initializeResponse = cloneJsonObject({
      protocolVersion: MCP_APPS_PROTOCOL_VERSION,
      hostInfo: options.hostInfo,
      hostCapabilities: this.#actions.capabilities,
      hostContext: this.#context,
    }, options.protocolLimits);
    // A peer can be destroyed before a host starts waiting for the handshake.
    void this.#ready.promise.catch(() => undefined);
    options.source.addEventListener('message', this.#receive);
  }

  /** Resolves after the view acknowledges initialization. A timed-out peer closes. */
  waitUntilInitialized(): Promise<void> {
    if (this.#phase === 'destroyed') return Promise.reject(new DisconnectedError('Host peer is closed.'));
    if ((this.#phase === 'waiting' || this.#phase === 'initializing') && this.#readyTimer === undefined) {
      this.#readyTimer = setTimeout(() => {
        this.#ready.reject(new RequestTimeoutError('ui/notifications/initialized', this.#timeoutMs));
        this.destroy();
      }, this.#timeoutMs);
    }
    return this.#ready.promise;
  }

  sendToolInputPartial({ arguments: args }: { readonly arguments: JsonObject }): void {
    this.#requireToolPhase('pending');
    this.#notify('ui/notifications/tool-input-partial', { arguments: args });
  }

  sendToolInput({ arguments: args = {} }: { readonly arguments?: JsonObject } = {}): void {
    this.#requireToolPhase('pending');
    this.#notify('ui/notifications/tool-input', { arguments: args });
    this.#toolPhase = 'input';
  }

  sendToolResult(result: unknown): void {
    this.#requireToolPhase('input');
    const params = cloneJsonObject(result, this.#options.protocolLimits);
    parseCallToolResult(params);
    this.#notify('ui/notifications/tool-result', params);
    this.#toolPhase = 'finished';
  }

  sendToolCancelled(reason?: string): void {
    if (this.#toolPhase === 'finished') throw new ProtocolError('The tool lifecycle has already finished.');
    this.#notify('ui/notifications/tool-cancelled', reason === undefined ? {} : { reason });
    this.#toolPhase = 'finished';
  }

  updateHostContext(patch: HostContext): void {
    const context = this.#parseContext(patch);
    if (context.displayMode && !this.#viewSupportsMode(context.displayMode)) {
      throw new ProtocolError('The view does not support this display mode.');
    }
    this.#notify('ui/notifications/host-context-changed', context);
    this.#context = mergeHostContext(this.#context, context);
  }

  /** Ask a negotiating or initialized view to clean up, then detach on reply, transport error, or timeout. */
  teardownResource(params: { readonly reason?: string } = {}): Promise<void> {
    if (this.#teardownPromise) return this.#teardownPromise;
    if (this.#phase !== 'ready' && this.#phase !== 'initializing') {
      this.destroy();
      return Promise.resolve();
    }
    const reply = pendingReply();
    this.#phase = 'tearing-down';
    clearTimeout(this.#readyTimer);
    this.#teardownReply = reply;
    this.#teardownPromise = reply.promise.finally(() => { this.destroy(); });
    this.#teardownTimer = setTimeout(() => {
      reply.reject(new RequestTimeoutError('ui/resource-teardown', this.#timeoutMs));
    }, this.#timeoutMs);
    this.#lifetime.abort(new DisconnectedError('Host peer is tearing down.'));
    try {
      this.#post({ jsonrpc: '2.0', id: TEARDOWN_ID, method: 'ui/resource-teardown', params });
    } catch (error) {
      reply.reject(error);
    }
    return this.#teardownPromise;
  }

  /** Detach immediately and abort host handlers. Safe to call more than once. */
  destroy(): void {
    if (this.#phase === 'destroyed') return;
    this.#phase = 'destroyed';
    this.#options.source.removeEventListener('message', this.#receive);
    clearTimeout(this.#readyTimer);
    clearTimeout(this.#teardownTimer);
    const error = new DisconnectedError('Host peer is closed.');
    this.#ready.reject(error);
    this.#teardownReply?.reject(error);
    this.#lifetime.abort(error);
    this.#active.clear();
  }

  #parseContext(context: HostContext): HostContext {
    const parsed = parseHostContext(cloneJsonObject(context, this.#options.protocolLimits));
    if (!parsed) throw new ProtocolError('Invalid host context.');
    return parsed;
  }

  #receiveEvent(event: MessageEventLike): void {
    const intake = readMcpMessage(event, this.#options.target, this.#origin, this.#options.protocolLimits);
    if (intake.kind !== 'accepted') return;
    const { message } = intake;
    switch (message.kind) {
      case 'request':
        void this.#handleRequest(message).catch(() => { this.destroy(); });
        return;
      case 'notification':
        this.#handleNotification(message.method, message.params);
        return;
      case 'success':
        if (message.id === TEARDOWN_ID) {
          if (isJsonObject(message.result)) this.#teardownReply?.resolve();
          else this.#teardownReply?.reject(new ProtocolError('Invalid view teardown result.'));
        }
        return;
      case 'failure':
        if (message.id === TEARDOWN_ID) {
          this.#teardownReply?.reject(new RpcError(message.error.code, 'View teardown failed.'));
        }
    }
  }

  #handleNotification(method: string, params: JsonObject | undefined): void {
    if (method === 'ui/notifications/initialized' && this.#phase === 'initializing') {
      this.#phase = 'ready';
      clearTimeout(this.#readyTimer);
      this.#ready.resolve();
      return;
    }
    if (this.#phase !== 'ready') return;
    if (method === 'notifications/cancelled') {
      const id = params?.['requestId'];
      if (typeof id === 'string' || typeof id === 'number') this.#active.get(id)?.abort();
      return;
    }
    if (method !== 'ui/notifications/size-changed') return;
    const size = sizeFromParams(params);
    if (size.width === undefined && size.height === undefined) return;
    // Notifications have no response channel. Isolate observer failures from the transport.
    void Promise.resolve().then(() => {
      if (this.#phase === 'ready') return this.#options.handlers?.sizeChanged?.(size);
    }).catch(() => undefined);
  }

  async #handleRequest(request: JsonRpcRequest): Promise<void> {
    if (this.#active.has(request.id)) return;
    if (this.#active.size >= MAX_ACTIVE_REQUESTS) {
      this.#respondError(request.id, new RpcError(-32000, 'Host request capacity reached.'));
      return;
    }
    const controller = request.method === 'tools/call' ? new AbortController() : undefined;
    this.#active.set(request.id, controller);
    const lifetime = this.#lifetime.signal;
    const signal = controller ? AbortSignal.any([lifetime, controller.signal]) : lifetime;
    try {
      const dispatched = this.#dispatch(request, signal);
      const payload = dispatched instanceof Promise ? await dispatched : dispatched;
      if (signal.aborted) return;
      // Host context can change between applying a mode and posting the reply.
      const result = request.method === 'ui/request-display-mode'
        ? { mode: this.#context.displayMode ?? 'inline' }
        : payload;
      this.#post({ jsonrpc: '2.0', id: request.id, result });
    } catch (error) {
      if (!signal.aborted) this.#respondError(request.id, error);
    } finally {
      this.#active.delete(request.id);
    }
  }

  #dispatch(request: JsonRpcRequest, signal: AbortSignal): object | Promise<object> | Promise<void> {
    if (request.method === 'ui/initialize' && this.#phase === 'waiting') {
      this.#appModes = appDisplayModes(request.params);
      if (!this.#viewSupportsMode(this.#context.displayMode ?? 'inline')) {
        this.#context = mergeHostContext(this.#context, { displayMode: 'inline' });
      }
      this.#phase = 'initializing';
      return { ...this.#initializeResponse, hostContext: this.#context };
    }
    if (this.#phase !== 'ready' || request.method === 'ui/initialize') {
      throw new RpcError(NOT_INITIALIZED, 'The host peer is unavailable for this request.');
    }
    if (request.method === 'ping') return {};
    if (request.method === 'ui/request-display-mode') return this.#requestDisplayMode(request.params);
    return this.#actions.handle(request, signal);
  }

  #viewSupportsMode(mode: DisplayMode): boolean {
    return this.#appModes.includes(mode);
  }

  #modeAvailable(mode: DisplayMode): boolean {
    return Boolean(this.#context.availableDisplayModes?.includes(mode)) && this.#viewSupportsMode(mode);
  }

  async #requestDisplayMode(params: JsonObject | undefined): Promise<void> {
    const mode = parseDisplayMode(params?.['mode']);
    const current = this.#context.displayMode ?? 'inline';
    const handle = this.#options.handlers?.requestDisplayMode;
    if (!mode) throw new RpcError(INVALID_PARAMS, 'Invalid display mode.');
    if (!handle || this.#changingMode || !this.#modeAvailable(mode)) return;
    this.#changingMode = true;
    try {
      const next = await handle({ mode }, { signal: this.#lifetime.signal });
      if (next !== current && !this.#modeAvailable(next)) throw new ProtocolError('Invalid resulting display mode.');
      this.#context = mergeHostContext(this.#context, { displayMode: next });
    } catch {
      throw new RpcError(INTERNAL_ERROR, 'Host display change failed.');
    } finally {
      this.#changingMode = false;
    }
  }

  #requireToolPhase(phase: ToolPhase): void {
    if (this.#toolPhase !== phase) throw new ProtocolError('Invalid tool notification order.');
  }

  #respondError(id: RequestId, error: unknown): void {
    const payload = error instanceof RpcError
      ? { code: error.code, message: error.message }
      : { code: INTERNAL_ERROR, message: 'Host request failed.' };
    this.#post({ jsonrpc: '2.0', id, error: payload });
  }

  #notify(method: string, params: object): void {
    if (this.#phase !== 'ready') throw new DisconnectedError('View has not initialized or the host peer is closed.');
    this.#post({ jsonrpc: '2.0', method, params });
  }

  #post(message: object): void {
    const payload = cloneJsonObject(message, this.#options.protocolLimits);
    this.#options.target.postMessage(payload, this.#origin);
  }
}
