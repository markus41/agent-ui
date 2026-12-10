import { describe, expect, it, vi } from 'vitest';
import type { FunctionN } from 'effect/Function';
import {
  CapabilityUnavailableError,
  DEFAULT_PROTOCOL_LIMITS,
  DisconnectedError,
  MCP_APPS_PROTOCOL_VERSION,
  McpAppBridge,
  McpAppHostPeer,
  ProtocolError,
  SandboxRelay,
  getToolUiResourceUri,
  parseJsonRpcMessage,
  type BridgeOptions,
  type McpAppHostPeerAuditRecord,
  type McpAppHostPeerOptions,
  type MessageEventLike,
  type MessageEventSource,
  type PostMessageTarget,
} from './index.js';

const hostOrigin = 'https://host.example';
const proxyOrigin = 'https://proxy.example';
const resourceUri = 'ui://test/widget';
const result = { content: [{ type: 'text', text: 'Done' }] };
const initialize = {
  jsonrpc: '2.0', id: 'initialize', method: 'ui/initialize',
  params: {
    protocolVersion: MCP_APPS_PROTOCOL_VERSION,
    appInfo: { name: 'Inline widget', version: '1' },
    appCapabilities: {},
  },
};

type MessageListener = Parameters<MessageEventSource['addEventListener']>[1];

function deferred<T>() {
  let resolve!: FunctionN<[value: T], void>;
  const promise = new Promise<T>(complete => { resolve = complete; });
  return { promise, resolve };
}

class Inbox {
  readonly listeners = new Set<MessageListener>();

  addEventListener(type: 'message', listener: MessageListener): void {
    expect(type).toBe('message');
    this.listeners.add(listener);
  }

  removeEventListener(type: 'message', listener: MessageListener): void {
    expect(type).toBe('message');
    this.listeners.delete(listener);
  }

  deliver(event: MessageEventLike): void {
    for (const listener of this.listeners) listener(event);
  }
}

function fixture(
  options: Partial<McpAppHostPeerOptions> = {},
  onTeardown?: BridgeOptions['onTeardown'],
) {
  const hostInbox = new Inbox();
  const proxyInbox = new Inbox();
  const viewInbox = new Inbox();
  const hostTraffic = vi.fn();
  const proxyAtHost: PostMessageTarget = {
    postMessage(data, targetOrigin) {
      expect(targetOrigin).toBe(proxyOrigin);
      hostTraffic(data);
      queueMicrotask(() => { proxyInbox.deliver({ data, source: hostAtProxy, origin: hostOrigin }); });
    },
  };
  const hostAtProxy: PostMessageTarget = {
    postMessage(data, targetOrigin) {
      expect(targetOrigin).toBe(hostOrigin);
      queueMicrotask(() => { hostInbox.deliver({ data, source: proxyAtHost, origin: proxyOrigin }); });
    },
  };
  const proxyAtView: PostMessageTarget = {
    postMessage(data, targetOrigin) {
      expect(targetOrigin).toBe(proxyOrigin);
      queueMicrotask(() => { proxyInbox.deliver({ data, source: viewAtProxy, origin: 'null' }); });
    },
  };
  const viewAtProxy: PostMessageTarget = {
    postMessage(data, targetOrigin) {
      expect(targetOrigin).toBe('*');
      queueMicrotask(() => { viewInbox.deliver({ data, source: proxyAtView, origin: proxyOrigin }); });
    },
  };
  const relay = new SandboxRelay({
    host: { target: hostAtProxy, source: proxyInbox, allowedOrigins: [hostOrigin], targetOrigin: hostOrigin },
    view: { target: viewAtProxy, source: proxyInbox, allowedOrigins: ['null'] },
  });
  const host = new McpAppHostPeer({
    target: proxyAtHost,
    source: hostInbox,
    targetOrigin: proxyOrigin,
    resourceUri,
    hostInfo: { name: 'Review host', version: '1' },
    ...options,
  });
  const view = new McpAppBridge({
    target: proxyAtView,
    source: viewInbox,
    allowedOrigins: [proxyOrigin],
    targetOrigin: proxyOrigin,
    appInfo: { name: 'Widget', version: '1' },
    appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
    ...(onTeardown && { onTeardown }),
  });
  return { host, view, relay, hostTraffic, hostInbox, proxyAtHost, proxyAtView };
}

describe('McpAppHostPeer through SandboxRelay', () => {
  it('negotiates, streams the tool lifecycle, and dispatches granted actions', async () => {
    const callTool = vi.fn(() => result);
    const readResource = vi.fn(() => ({ contents: [{ uri: resourceUri, text: 'Data' }] }));
    const openLink = vi.fn(() => ({}));
    const message = vi.fn(() => ({}));
    const sizeChanged = vi.fn();
    const onTeardown = vi.fn();
    const { host, view, relay, hostInbox } = fixture({
      hostContext: {
        theme: 'dark',
        displayMode: 'inline',
        availableDisplayModes: ['inline', 'fullscreen'],
        safeAreaInsets: { top: 4, right: 0, bottom: 4, left: 0 },
        locale: 'en-US',
      },
      grantedCapabilities: ['invoke-host-tool', 'read-host-resource', 'open-external-link', 'send-host-message'],
      handlers: {
        callTool, readResource, openLink, message: { handle: message }, sizeChanged,
        requestDisplayMode: ({ mode }) => mode,
      },
    }, onTeardown);
    const input = vi.fn();
    const partial = vi.fn();
    const output = vi.fn();
    view.on('toolInput', input);
    view.on('toolInputPartial', partial);
    view.on('toolResult', output);
    try {
      expect(() => { host.sendToolInput(); }).toThrow(DisconnectedError);
      const ready = host.waitUntilInitialized();
      const initialized = await view.connect();
      await ready;
      expect(relay.viewInitialized).toBe(true);
      expect(initialized).toMatchObject({
        hostInfo: { name: 'Review host' },
        hostContext: { theme: 'dark', locale: 'en-US', safeAreaInsets: { top: 4 } },
        hostCapabilities: { serverTools: {}, serverResources: {}, openLinks: {}, message: { text: {} } },
      });
      expect(() => { host.sendToolResult(result); }).toThrow(ProtocolError);
      host.sendToolInputPartial({ arguments: { query: 'a' } });
      host.sendToolInput({ arguments: { query: 'abc' } });
      expect(() => { host.sendToolInput(); }).toThrow(ProtocolError);
      host.sendToolResult(result);
      host.updateHostContext({ theme: 'light' });
      view.reportSize(50, 100);
      expect(await view.requestDisplayMode('fullscreen')).toBe('fullscreen');
      expect(view.hostContext).toMatchObject({ theme: 'light', displayMode: 'fullscreen', locale: 'en-US' });
      expect(partial).toHaveBeenCalledWith({ arguments: { query: 'a' } });
      expect(input).toHaveBeenCalledWith({ arguments: { query: 'abc' } });
      expect(output).toHaveBeenCalledWith(result);
      expect(sizeChanged).toHaveBeenCalledWith({ width: 50, height: 100 });
      expect(await view.callTool('workspace.lookup', { id: 'record' })).toEqual(result);
      expect(callTool).toHaveBeenCalledWith({ name: 'workspace.lookup', arguments: { id: 'record' } }, {
        signal: expect.any(AbortSignal),
      });
      expect(await view.readResource(resourceUri)).toEqual({ contents: [{ uri: resourceUri, text: 'Data' }] });
      expect(await view.openLink('https://example.com')).toEqual({});
      expect(openLink).toHaveBeenCalledWith({ url: 'https://example.com/' }, { signal: expect.any(AbortSignal) });
      expect(await view.sendMessage('Hello')).toEqual({});
      expect(message).toHaveBeenCalledWith(
        { role: 'user', content: [{ type: 'text', text: 'Hello' }] },
        { signal: expect.any(AbortSignal) },
      );
      await host.teardownResource({ reason: 'Close panel' });
      expect(onTeardown).toHaveBeenCalledWith('Close panel');
      expect(hostInbox.listeners.size).toBe(0);
      expect(view.state).toBe('idle');
    } finally {
      host.destroy();
      relay.destroy();
      view.destroy();
    }
  });

  it('contains unreadable events and checks the sender before reading the payload', async () => {
    const { host, view, relay, hostInbox, proxyAtHost } = fixture();
    const readPayload = vi.fn(() => { throw new Error('Unreadable payload'); });

    try {
      await view.connect();
      await host.waitUntilInitialized();
      hostInbox.deliver({ source: {}, origin: proxyOrigin, get data() { return readPayload(); } });
      expect(readPayload).not.toHaveBeenCalled();

      hostInbox.deliver({ source: proxyAtHost, origin: proxyOrigin, get data() { return readPayload(); } });
      expect(readPayload).toHaveBeenCalledTimes(1);
      await expect(view.ping()).resolves.toBeUndefined();
    } finally {
      host.destroy();
      relay.destroy();
      view.destroy();
    }
  });

  it('enforces source, origin, message limits, and grants against raw requests', async () => {
    const callTool = vi.fn(() => result);
    const openLink = vi.fn(() => ({}));
    const records: McpAppHostPeerAuditRecord[] = [];
    const { host, view, relay, hostTraffic, hostInbox, proxyAtHost, proxyAtView } = fixture({
      grantedCapabilities: ['invoke-host-tool'],
      protocolLimits: { ...DEFAULT_PROTOCOL_LIMITS, maxStringLength: 200 },
      handlers: { callTool, openLink },
      onAudit: (record) => records.push(record),
    });
    try {
      const request = { jsonrpc: '2.0', id: 'forged', method: 'tools/call', params: { name: 'test' } };
      hostInbox.deliver({ data: request, source: proxyAtHost, origin: proxyOrigin });
      await view.connect();
      await host.waitUntilInitialized();
      expect(callTool).not.toHaveBeenCalled();
      await expect(view.openLink('https://example.com')).rejects.toBeInstanceOf(CapabilityUnavailableError);
      hostTraffic.mockClear();
      hostInbox.deliver({ data: request, source: proxyAtHost, origin: hostOrigin });
      hostInbox.deliver({ data: request, source: {}, origin: proxyOrigin });
      proxyAtView.postMessage({
        ...request, params: { name: 'test', arguments: { oversized: 'x'.repeat(201) } },
      }, proxyOrigin);
      proxyAtView.postMessage({
        jsonrpc: '2.0', id: 'denied', method: 'ui/open-link', params: { url: 'https://example.com' },
      }, proxyOrigin);
      await view.ping();
      expect(callTool).not.toHaveBeenCalled();
      expect(openLink).not.toHaveBeenCalled();
      const replies = hostTraffic.mock.calls.flat();
      expect(replies).toHaveLength(2);
      expect(replies).toContainEqual({
        jsonrpc: '2.0', id: 'denied', error: { code: -32000, message: 'Host capability unavailable.' },
      });
      expect(replies).toContainEqual({ jsonrpc: '2.0', id: expect.any(Number), result: {} });
      expect(records).toEqual([{
        capability: 'open-external-link', outcome: 'blocked', requestId: 'denied', resourceUri,
        atMs: expect.any(Number),
      }]);
    } finally {
      host.destroy();
      relay.destroy();
      view.destroy();
    }
  });

  it.each([
    { appCapabilities: {}, displayMode: 'inline', handlerCalls: 0 },
    { appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] }, displayMode: 'fullscreen', handlerCalls: 1 },
  ])('uses $displayMode at initialization and in the fullscreen reply', async ({ appCapabilities, displayMode, handlerCalls }) => {
    const requestDisplayMode = vi.fn(() => 'fullscreen' as const);
    const { host, view, relay, hostTraffic, proxyAtView } = fixture({
      hostContext: { displayMode: 'fullscreen', availableDisplayModes: ['inline', 'fullscreen'] },
      handlers: { requestDisplayMode },
    });
    try {
      proxyAtView.postMessage({ ...initialize, params: { ...initialize.params, appCapabilities } }, proxyOrigin);
      proxyAtView.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/initialized' }, proxyOrigin);
      await host.waitUntilInitialized();
      expect(hostTraffic).toHaveBeenCalledWith(expect.objectContaining({
        id: 'initialize',
        result: expect.objectContaining({ hostContext: expect.objectContaining({ displayMode }) }),
      }));
      proxyAtView.postMessage({
        jsonrpc: '2.0', id: 'expand', method: 'ui/request-display-mode', params: { mode: 'fullscreen' },
      }, proxyOrigin);
      await vi.waitFor(() => {
        expect(hostTraffic).toHaveBeenCalledWith({ jsonrpc: '2.0', id: 'expand', result: { mode: displayMode } });
      }, { timeout: 1000 });
      expect(requestDisplayMode).toHaveBeenCalledTimes(handlerCalls);
    } finally {
      host.destroy();
      relay.destroy();
      view.destroy();
    }
  });

  it('reports the mode active when an interrupted display request replies', async () => {
    const started = deferred<undefined>();
    const transition = deferred<'fullscreen'>();
    const requestDisplayMode = vi.fn(() => {
      started.resolve(undefined);
      return transition.promise;
    });
    const { host, view, relay, hostTraffic } = fixture({
      hostContext: { availableDisplayModes: ['inline', 'fullscreen'] },
      handlers: { requestDisplayMode },
    });
    try {
      await view.connect();
      await host.waitUntilInitialized();
      const controller = new AbortController();
      const expanding = expect(view.requestDisplayMode('fullscreen', { signal: controller.signal }))
        .rejects.toMatchObject({ name: 'AbortError' });
      await started.promise;
      controller.abort();
      await expanding;
      expect(await view.requestDisplayMode('inline')).toBe('inline');
      expect(requestDisplayMode).toHaveBeenCalledOnce();
      hostTraffic.mockClear();

      transition.resolve('fullscreen');
      // This context update runs after the handler commits the mode and before the reply.
      queueMicrotask(() => { host.updateHostContext({ displayMode: 'inline', theme: 'dark' }); });

      await vi.waitFor(() => {
        expect(hostTraffic).toHaveBeenNthCalledWith(1, expect.objectContaining({
          method: 'ui/notifications/host-context-changed', params: { displayMode: 'inline', theme: 'dark' },
        }));
        expect(hostTraffic).toHaveBeenNthCalledWith(2, expect.objectContaining({ result: { mode: 'inline' } }));
        expect(view.hostContext).toMatchObject({ displayMode: 'inline', theme: 'dark' });
      }, { timeout: 1000 });
    } finally {
      transition.resolve('fullscreen');
      host.destroy();
      relay.destroy();
      view.destroy();
    }
  });

  it('waits for teardown past the original initialization deadline', async () => {
    const { host, view, relay, hostTraffic, proxyAtView } = fixture({ requestTimeoutMs: 100 });
    vi.useFakeTimers();
    try {
      const ready = host.waitUntilInitialized().catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(80);
      proxyAtView.postMessage(initialize, proxyOrigin);
      await vi.advanceTimersByTimeAsync(0);
      expect(hostTraffic).toHaveBeenCalledWith(expect.objectContaining({ id: 'initialize', result: expect.anything() }));
      const closed = host.teardownResource().then(() => 'acknowledged', (error: unknown) => error);
      const teardown = parseJsonRpcMessage(hostTraffic.mock.lastCall?.[0]);
      expect(teardown).toMatchObject({ kind: 'request', method: 'ui/resource-teardown' });
      if (teardown?.kind !== 'request') throw new Error('The peer did not send teardown.');
      await vi.advanceTimersByTimeAsync(30);
      proxyAtView.postMessage({ jsonrpc: '2.0', id: teardown.id, result: {} }, proxyOrigin);
      await vi.advanceTimersByTimeAsync(0);
      expect(await closed).toBe('acknowledged');
      expect(await ready).toBeInstanceOf(DisconnectedError);
    } finally {
      host.destroy();
      relay.destroy();
      view.destroy();
      vi.useRealTimers();
    }
  });

  it('stops dispatch when the host retires the peer on grant revocation', async () => {
    const callTool = vi.fn(() => result);
    const { host, view, relay, proxyAtView, hostTraffic } = fixture({
      grantedCapabilities: ['invoke-host-tool'], handlers: { callTool },
    });
    try {
      await view.connect();
      await host.waitUntilInitialized();
      host.destroy();
      proxyAtView.postMessage({
        jsonrpc: '2.0', id: 'revoked', method: 'tools/call', params: { name: 'lookup' },
      }, proxyOrigin);
      await new Promise<void>(resolve => { setTimeout(resolve, 0); });
      expect(callTool).not.toHaveBeenCalled();
      expect(hostTraffic).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'revoked' }));
    } finally {
      host.destroy();
      relay.destroy();
      view.destroy();
    }
  });

  it('aborts only the cancelled view tool call and drops its late reply', async () => {
    const { promise: pending, resolve: complete } = deferred<typeof result>();
    const signals = new Map<string, AbortSignal>();
    const callTool = vi.fn(({ name }: { name: string }, { signal }: { signal: AbortSignal }) => {
      signals.set(name, signal);
      return pending;
    });
    const { host, view, relay, hostTraffic, proxyAtView } = fixture({
      grantedCapabilities: ['invoke-host-tool'],
      handlers: { callTool },
    });
    try {
      await view.connect();
      await host.waitUntilInitialized();
      proxyAtView.postMessage({
        jsonrpc: '2.0', id: 'stopped', method: 'tools/call', params: { name: 'lookup' },
      }, proxyOrigin);
      const sibling = view.callTool('sibling').catch((error: unknown) => error);
      await view.ping();
      expect(callTool).toHaveBeenCalledTimes(2);

      proxyAtView.postMessage({
        jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 'stopped' },
      }, proxyOrigin);
      await view.ping();
      expect(signals.get('lookup')?.aborted).toBe(true);
      expect(signals.get('sibling')?.aborted).toBe(false);

      complete(result);
      expect(await sibling).toEqual(result);
      expect(hostTraffic).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'stopped' }));
    } finally {
      complete(result);
      host.destroy();
      relay.destroy();
      view.destroy();
    }
  });

  it('aborts in-flight handlers and drops late replies during teardown', async () => {
    const { promise: pending, resolve: complete } = deferred<typeof result>();
    const callTool = vi.fn(({ name }: { name: string }, { signal }: { signal: AbortSignal }) => {
      expect(name).toBe('lookup');
      expect(signal.aborted).toBe(false);
      return pending;
    });
    const { host, view, relay, hostTraffic } = fixture({
      grantedCapabilities: ['invoke-host-tool'],
      handlers: { callTool },
    });
    try {
      await view.connect();
      await host.waitUntilInitialized();
      const rejected = expect(view.callTool('lookup')).rejects.toBeInstanceOf(DisconnectedError);
      await view.ping();
      expect(callTool).toHaveBeenCalledOnce();
      const signal = callTool.mock.calls[0]?.[1].signal;
      hostTraffic.mockClear();
      await host.teardownResource();
      await rejected;
      expect(signal?.aborted).toBe(true);
      complete(result);
      await pending;
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect(hostTraffic.mock.calls.flat()).toEqual([
        expect.objectContaining({ method: 'ui/resource-teardown' }),
      ]);
    } finally {
      host.destroy();
      relay.destroy();
      view.destroy();
    }
  });
});

it('finds nested and legacy tool resource metadata', () => {
  expect(getToolUiResourceUri({ _meta: { ui: { resourceUri }, 'ui/resourceUri': 'ui://legacy/widget' } }))
    .toBe(resourceUri);
  expect(getToolUiResourceUri({ _meta: { 'ui/resourceUri': resourceUri } })).toBe(resourceUri);
  expect(getToolUiResourceUri({ _meta: { ui: { visibility: ['app'] } } })).toBeUndefined();
  expect(() => getToolUiResourceUri({ _meta: { ui: { resourceUri: 'https://test.example' } } }))
    .toThrow(ProtocolError);
});
