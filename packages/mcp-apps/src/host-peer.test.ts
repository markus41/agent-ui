import { describe, expect, it, vi } from 'vitest';
import {
  CapabilityUnavailableError,
  DEFAULT_PROTOCOL_LIMITS,
  DisconnectedError,
  McpAppBridge,
  McpAppHostPeer,
  ProtocolError,
  SandboxRelay,
  getToolUiResourceUri,
  type McpAppHostPeerAuditRecord,
  type McpAppHostPeerOptions,
  type MessageEventLike,
  type PostMessageTarget,
} from './index.js';

const hostOrigin = 'https://host.example';
const proxyOrigin = 'https://proxy.example';
const resourceUri = 'ui://test/widget';
const result = { content: [{ type: 'text', text: 'Done' }] };

class Inbox {
  readonly listeners = new Set<(event: MessageEventLike) => void>();

  addEventListener(_type: 'message', listener: (event: MessageEventLike) => void): void {
    this.listeners.add(listener);
  }

  removeEventListener(_type: 'message', listener: (event: MessageEventLike) => void): void {
    this.listeners.delete(listener);
  }

  deliver(event: MessageEventLike): void {
    for (const listener of this.listeners) listener(event);
  }
}

function fixture(
  options: Partial<McpAppHostPeerOptions> = {},
  onTeardown?: (reason: string) => void | Promise<void>,
) {
  const hostInbox = new Inbox();
  const proxyInbox = new Inbox();
  const viewInbox = new Inbox();
  const hostTraffic = vi.fn<(data: unknown) => void>();
  const proxyAtHost: PostMessageTarget = {
    postMessage(data, targetOrigin) {
      expect(targetOrigin).toBe(proxyOrigin);
      hostTraffic(data);
      queueMicrotask(() => proxyInbox.deliver({ data, source: hostAtProxy, origin: hostOrigin }));
    },
  };
  const hostAtProxy: PostMessageTarget = {
    postMessage(data, targetOrigin) {
      expect(targetOrigin).toBe(hostOrigin);
      queueMicrotask(() => hostInbox.deliver({ data, source: proxyAtHost, origin: proxyOrigin }));
    },
  };
  const proxyAtView: PostMessageTarget = {
    postMessage(data, targetOrigin) {
      expect(targetOrigin).toBe(proxyOrigin);
      queueMicrotask(() => proxyInbox.deliver({ data, source: viewAtProxy, origin: 'null' }));
    },
  };
  const viewAtProxy: PostMessageTarget = {
    postMessage(data, targetOrigin) {
      expect(targetOrigin).toBe('*');
      queueMicrotask(() => viewInbox.deliver({ data, source: proxyAtView, origin: proxyOrigin }));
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
      expect(() => host.sendToolInput()).toThrow(DisconnectedError);
      const ready = host.waitUntilInitialized();
      const initialized = await view.connect();
      await ready;
      expect(relay.viewInitialized).toBe(true);
      expect(initialized).toMatchObject({
        hostInfo: { name: 'Review host' },
        hostContext: { theme: 'dark', locale: 'en-US', safeAreaInsets: { top: 4 } },
        hostCapabilities: { serverTools: {}, serverResources: {}, openLinks: {}, message: { text: {} } },
      });
      expect(() => host.sendToolResult(result)).toThrow(ProtocolError);
      host.sendToolInputPartial({ arguments: { query: 'a' } });
      host.sendToolInput({ arguments: { query: 'abc' } });
      expect(() => host.sendToolInput()).toThrow(ProtocolError);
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

  it('aborts only the cancelled view tool call and drops its late reply', async () => {
    let complete!: (value: typeof result) => void;
    const pending = new Promise<typeof result>((resolve) => { complete = resolve; });
    const callTool = vi.fn((_params: unknown, _context: { signal: AbortSignal }) => pending);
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
      expect(callTool.mock.calls[0]?.[1].signal.aborted).toBe(true);
      expect(callTool.mock.calls[1]?.[1].signal.aborted).toBe(false);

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
    let complete!: (value: typeof result) => void;
    const pending = new Promise<typeof result>((resolve) => { complete = resolve; });
    const callTool = vi.fn((_params: unknown, { signal }: { signal: AbortSignal }) => {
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
