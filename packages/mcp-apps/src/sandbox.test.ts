import { describe, expect, it, vi } from 'vitest';
import { McpAppBridge, type MessageEventLike, type MessageEventSource, type PostMessageTarget } from './bridge.js';
import {
  SANDBOX_PROXY_READY_METHOD,
  SANDBOX_RESOURCE_READY_METHOD,
  SandboxRelay,
  createSandboxResourceReadyNotification,
  parseSandboxProxyReady,
  parseSandboxResourceReady,
  type SandboxRelayProtocolErrorEvent,
} from './sandbox.js';
import { MCP_APPS_PROTOCOL_VERSION, ProtocolError } from './types.js';

const VALID_HTML = '<!doctype html><html><body>widget</body></html>';

describe('createSandboxResourceReadyNotification', () => {
  it('builds the notification with only the supplied optional fields', () => {
    expect(createSandboxResourceReadyNotification({ html: VALID_HTML })).toEqual({
      jsonrpc: '2.0',
      method: SANDBOX_RESOURCE_READY_METHOD,
      params: { html: VALID_HTML },
    });
  });

  it('validates csp, permissions, and the sandbox attribute override like server.ts', () => {
    const notification = createSandboxResourceReadyNotification({
      html: VALID_HTML,
      csp: { connectDomains: ['https://api.example.test'] },
      permissions: { camera: {} },
      sandbox: 'allow-scripts allow-same-origin',
    });
    expect(notification.params).toEqual({
      html: VALID_HTML,
      csp: { connectDomains: ['https://api.example.test'] },
      permissions: { camera: {} },
      sandbox: 'allow-scripts allow-same-origin',
    });
  });

  it('rejects HTML that is not a bounded HTML5 document', () => {
    expect(() => createSandboxResourceReadyNotification({ html: '' })).toThrow(ProtocolError);
    expect(() => createSandboxResourceReadyNotification({ html: '<body>no doctype</body>' })).toThrow(ProtocolError);
  });

  it('rejects a malformed CSP or permissions object, matching validateResourceCsp/validatePermissions', () => {
    expect(() =>
      createSandboxResourceReadyNotification({ html: VALID_HTML, csp: { connectDomains: ['not-a-url'] } as never }),
    ).toThrow(ProtocolError);
    expect(() =>
      createSandboxResourceReadyNotification({ html: VALID_HTML, permissions: { microphone: { extra: true } } as never }),
    ).toThrow(ProtocolError);
  });

  it('rejects a sandbox attribute override with an unrecognized or duplicate token', () => {
    expect(() => createSandboxResourceReadyNotification({ html: VALID_HTML, sandbox: 'allow-scripts allow-teleport' })).toThrow(
      ProtocolError,
    );
    expect(() => createSandboxResourceReadyNotification({ html: VALID_HTML, sandbox: 'allow-scripts allow-scripts' })).toThrow(
      ProtocolError,
    );
  });
});

describe('parseSandboxProxyReady', () => {
  it('accepts the reserved notification with empty or absent params', () => {
    expect(parseSandboxProxyReady({ jsonrpc: '2.0', method: SANDBOX_PROXY_READY_METHOD })).toEqual({});
    expect(parseSandboxProxyReady({ jsonrpc: '2.0', method: SANDBOX_PROXY_READY_METHOD, params: {} })).toEqual({});
  });

  it('returns null for anything malformed', () => {
    expect(parseSandboxProxyReady(null)).toBeNull();
    expect(parseSandboxProxyReady('not json-rpc')).toBeNull();
    expect(parseSandboxProxyReady({ jsonrpc: '2.0', method: 'ui/initialize', id: 1 })).toBeNull();
    expect(parseSandboxProxyReady({ jsonrpc: '2.0', method: SANDBOX_PROXY_READY_METHOD, params: { extra: true } })).toBeNull();
    // A request (carries an id) is not the reserved notification, even with the right method.
    expect(parseSandboxProxyReady({ jsonrpc: '2.0', id: 1, method: SANDBOX_PROXY_READY_METHOD })).toBeNull();
  });
});

describe('parseSandboxResourceReady', () => {
  it('round-trips what createSandboxResourceReadyNotification builds', () => {
    const notification = createSandboxResourceReadyNotification({
      html: VALID_HTML,
      csp: { frameDomains: ['https://embed.example.test'] },
      permissions: { geolocation: {} },
      sandbox: 'allow-scripts allow-same-origin',
    });
    expect(parseSandboxResourceReady(notification)).toEqual(notification.params);
  });

  it('returns null for anything malformed', () => {
    expect(parseSandboxResourceReady(null)).toBeNull();
    expect(parseSandboxResourceReady({ jsonrpc: '2.0', method: SANDBOX_RESOURCE_READY_METHOD, params: {} })).toBeNull();
    expect(
      parseSandboxResourceReady({
        jsonrpc: '2.0',
        method: SANDBOX_RESOURCE_READY_METHOD,
        params: { html: '<body>no doctype</body>' },
      }),
    ).toBeNull();
    expect(
      parseSandboxResourceReady({
        jsonrpc: '2.0',
        method: SANDBOX_RESOURCE_READY_METHOD,
        params: { html: VALID_HTML, sandbox: 'allow-teleport' },
      }),
    ).toBeNull();
    expect(parseSandboxResourceReady({ jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: {} })).toBeNull();
  });
});

// --- SandboxRelay -----------------------------------------------------------

type Handler = (event: MessageEventLike) => void;
type LinkSide = { readonly target: PostMessageTarget; readonly source: MessageEventSource };

/**
 * A direct two-party postMessage link, mirroring real MessageEvent semantics:
 * `leftSide.target` is `rightIdentity` — the object leftSide posts through,
 * which is also what rightSide's `expectedSource` default (its own `target`,
 * i.e. `leftIdentity`) must NOT equal, and vice versa. Posting on a side's
 * `target` delivers to the *other* side's listeners, with `event.source` set
 * to the sender's own identity object (what the recipient was given as its
 * `target`), exactly as two real windows would observe each other.
 */
function createLink(leftOrigin = 'https://left.example', rightOrigin = 'https://right.example') {
  const listenersLeft = new Set<Handler>();
  const listenersRight = new Set<Handler>();
  const leftIdentity: PostMessageTarget = {
    postMessage: (message) => {
      listenersLeft.forEach((listener) => listener({ data: message, source: rightIdentity, origin: rightOrigin }));
    },
  };
  const rightIdentity: PostMessageTarget = {
    postMessage: (message) => {
      listenersRight.forEach((listener) => listener({ data: message, source: leftIdentity, origin: leftOrigin }));
    },
  };
  const leftSource: MessageEventSource = {
    addEventListener: (_type, listener) => void listenersLeft.add(listener),
    removeEventListener: (_type, listener) => void listenersLeft.delete(listener),
  };
  const rightSource: MessageEventSource = {
    addEventListener: (_type, listener) => void listenersRight.add(listener),
    removeEventListener: (_type, listener) => void listenersRight.delete(listener),
  };
  return {
    leftSide: { target: rightIdentity, source: leftSource } satisfies LinkSide,
    rightSide: { target: leftIdentity, source: rightSource } satisfies LinkSide,
  };
}

function collect(source: MessageEventSource): unknown[] {
  const received: unknown[] = [];
  source.addEventListener('message', (event) => void received.push(event.data));
  return received;
}

describe('SandboxRelay — generic forwarding', () => {
  it('forwards a non-sandbox notification in both directions', () => {
    const viewLink = createLink();
    const hostLink = createLink();
    const hostReceived = collect(hostLink.rightSide.source);
    const viewReceived = collect(viewLink.leftSide.source);
    const relay = new SandboxRelay({ host: hostLink.leftSide, view: viewLink.rightSide });

    // View -> Host: not gated by the initialization policy.
    viewLink.leftSide.target.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { width: 1, height: 1 } }, '*');
    expect(hostReceived).toEqual([{ jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { width: 1, height: 1 } }]);

    // Host -> View: allowed once the view has initialized.
    viewLink.leftSide.target.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/initialized' }, '*');
    expect(relay.viewInitialized).toBe(true);
    hostLink.rightSide.target.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { theme: 'dark' } }, '*');
    expect(viewReceived).toContainEqual({ jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { theme: 'dark' } });
  });

  it('never forwards a ui/notifications/sandbox-* message in either direction', () => {
    const viewLink = createLink();
    const hostLink = createLink();
    const hostReceived = collect(hostLink.rightSide.source);
    const viewReceived = collect(viewLink.leftSide.source);
    new SandboxRelay({ host: hostLink.leftSide, view: viewLink.rightSide });

    hostLink.rightSide.target.postMessage(
      { jsonrpc: '2.0', method: SANDBOX_RESOURCE_READY_METHOD, params: { html: VALID_HTML } },
      '*',
    );
    viewLink.leftSide.target.postMessage({ jsonrpc: '2.0', method: SANDBOX_PROXY_READY_METHOD, params: {} }, '*');

    expect(viewReceived).toEqual([]);
    expect(hostReceived).toEqual([]);
  });

  it('authenticates inbound events by exact source identity and rejects impostors', () => {
    const viewLink = createLink();
    const hostTarget: PostMessageTarget = { postMessage: () => undefined };
    let hostHandler: Handler | undefined;
    const hostSource: MessageEventSource = {
      addEventListener: (_type, listener) => {
        hostHandler = listener;
      },
      removeEventListener: () => undefined,
    };
    const viewReceived = collect(viewLink.leftSide.source);
    new SandboxRelay({ host: { target: hostTarget, source: hostSource }, view: viewLink.rightSide });

    expect(hostHandler).toBeDefined();
    // A well-formed message whose MessageEvent.source is not the configured
    // host target (the exact-identity check McpAppBridge also applies).
    hostHandler?.({
      data: { jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: {} },
      source: {},
      origin: 'https://evil.example',
    });

    expect(viewReceived).toEqual([]);
  });

  it('honors an allowedOrigins allowlist per side', () => {
    const viewLink = createLink('https://view.example', 'https://relay-view.example');
    const hostLink = createLink('https://relay-host.example', 'https://host.example');
    const hostReceived = collect(hostLink.rightSide.source);
    new SandboxRelay({
      host: { ...hostLink.leftSide, allowedOrigins: ['https://relay-host.example'] },
      view: { ...viewLink.rightSide, allowedOrigins: ['https://view.example'] },
    });

    viewLink.leftSide.target.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { width: 1, height: 1 } }, '*');
    expect(hostReceived).toHaveLength(1);
  });

  it('rejects an event whose origin the allowedOrigins policy does not accept', () => {
    const viewLink = createLink('https://untrusted.example', 'https://relay-view.example');
    const hostLink = createLink();
    const hostReceived = collect(hostLink.rightSide.source);
    new SandboxRelay({
      host: hostLink.leftSide,
      view: { ...viewLink.rightSide, allowedOrigins: ['https://trusted.example'] },
    });

    viewLink.leftSide.target.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { width: 1, height: 1 } }, '*');
    expect(hostReceived).toEqual([]);
  });

  it('stops relaying after destroy()', () => {
    const viewLink = createLink();
    const hostLink = createLink();
    const hostReceived = collect(hostLink.rightSide.source);
    const relay = new SandboxRelay({ host: hostLink.leftSide, view: viewLink.rightSide });
    relay.destroy();

    viewLink.leftSide.target.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/size-changed', params: { width: 1, height: 1 } }, '*');
    expect(hostReceived).toEqual([]);
  });

  it('forwards a host request/notification sent before the view initializes, and reports the host violation', () => {
    const viewLink = createLink();
    const hostLink = createLink();
    const viewReceived = collect(viewLink.leftSide.source);
    const errors: SandboxRelayProtocolErrorEvent[] = [];
    const relay = new SandboxRelay({
      host: hostLink.leftSide,
      view: viewLink.rightSide,
      onProtocolError: (event) => errors.push(event),
    });

    hostLink.rightSide.target.postMessage(
      { jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { theme: 'dark' } },
      '*',
    );

    // Forwarding is the relay's own MUST (spec rule 6); the ordering MUST is
    // the Host's, so the message goes through and the violation is reported.
    expect(viewReceived).toEqual([
      { jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { theme: 'dark' } },
    ]);
    expect(relay.viewInitialized).toBe(false);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.error).toBeInstanceOf(ProtocolError);
    expect(errors[0]?.error.message).toContain('before it initialized');
    expect(errors[0]?.raw).toEqual({ jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { theme: 'dark' } });
  });

  it('never withholds ui/resource-teardown, which the host sends unconditionally and waits on', () => {
    const viewLink = createLink();
    const hostLink = createLink();
    const viewReceived = collect(viewLink.leftSide.source);
    const errors: SandboxRelayProtocolErrorEvent[] = [];
    new SandboxRelay({ host: hostLink.leftSide, view: viewLink.rightSide, onProtocolError: (event) => errors.push(event) });

    hostLink.rightSide.target.postMessage(
      { jsonrpc: '2.0', id: 7, method: 'ui/resource-teardown', params: { reason: 'closed' } },
      '*',
    );

    expect(viewReceived).toEqual([{ jsonrpc: '2.0', id: 7, method: 'ui/resource-teardown', params: { reason: 'closed' } }]);
    expect(errors).toHaveLength(1);
  });

  it('still forwards a Host response (success/failure) even before the view has initialized', () => {
    const viewLink = createLink();
    const hostLink = createLink();
    const viewReceived = collect(viewLink.leftSide.source);
    const relay = new SandboxRelay({ host: hostLink.leftSide, view: viewLink.rightSide });

    hostLink.rightSide.target.postMessage(
      { jsonrpc: '2.0', id: 1, result: { protocolVersion: MCP_APPS_PROTOCOL_VERSION } },
      '*',
    );

    expect(relay.viewInitialized).toBe(false);
    expect(viewReceived).toEqual([{ jsonrpc: '2.0', id: 1, result: { protocolVersion: MCP_APPS_PROTOCOL_VERSION } }]);
  });

  it('reports malformed JSON-RPC from either side instead of forwarding it', () => {
    const viewLink = createLink();
    const hostLink = createLink();
    const hostReceived = collect(hostLink.rightSide.source);
    const errors: SandboxRelayProtocolErrorEvent[] = [];
    new SandboxRelay({
      host: hostLink.leftSide,
      view: viewLink.rightSide,
      onProtocolError: (event) => errors.push(event),
    });

    viewLink.leftSide.target.postMessage({ not: 'json-rpc' }, '*');
    expect(hostReceived).toEqual([]);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.error.message).toContain('View sent malformed JSON-RPC');
  });
});

describe('SandboxRelay fixture — a McpAppBridge view wired through the relay to a scripted host', () => {
  it('round-trips initialize, initialized, a host notification, and teardown', async () => {
    const viewLink = createLink();
    const hostLink = createLink();
    const hostReceived: unknown[] = [];
    hostLink.rightSide.source.addEventListener('message', (event) => void hostReceived.push(event.data));
    const errors: SandboxRelayProtocolErrorEvent[] = [];

    new SandboxRelay({
      host: hostLink.leftSide,
      view: viewLink.rightSide,
      onProtocolError: (event) => errors.push(event),
    });

    const teardownReasons: string[] = [];
    const bridge = new McpAppBridge({
      target: viewLink.leftSide.target,
      source: viewLink.leftSide.source,
      appInfo: { name: 'sandboxed-view', version: '1.0.0' },
      onTeardown: (reason) => void teardownReasons.push(reason),
    });

    const connected = bridge.connect();
    await vi.waitFor(() => expect(hostReceived.length).toBeGreaterThan(0));
    const initRequest = hostReceived[0] as { id: number; method: string };
    expect(initRequest.method).toBe('ui/initialize');

    hostLink.rightSide.target.postMessage(
      {
        jsonrpc: '2.0',
        id: initRequest.id,
        result: {
          protocolVersion: MCP_APPS_PROTOCOL_VERSION,
          hostInfo: { name: 'scripted-host', version: '1.0.0' },
          hostCapabilities: {},
        },
      },
      '*',
    );

    await connected;
    expect(
      hostReceived.some((message) => (message as { method?: string }).method === 'ui/notifications/initialized'),
    ).toBe(true);

    let hostContext: unknown;
    bridge.on('hostContextChanged', (context) => {
      hostContext = context;
    });
    hostLink.rightSide.target.postMessage(
      { jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { theme: 'dark' } },
      '*',
    );
    expect(hostContext).toEqual({ theme: 'dark' });

    hostLink.rightSide.target.postMessage(
      { jsonrpc: '2.0', id: 'teardown-1', method: 'ui/resource-teardown', params: { reason: 'closing' } },
      '*',
    );
    await vi.waitFor(() => expect(teardownReasons).toContain('closing'));
    expect(hostReceived).toContainEqual({ jsonrpc: '2.0', id: 'teardown-1', result: {} });

    expect(errors).toEqual([]);
  });

  it('forwards and reports a scripted host message sent before the bridge has initialized', () => {
    const viewLink = createLink();
    const hostLink = createLink();
    const viewReceived: unknown[] = [];
    viewLink.leftSide.source.addEventListener('message', (event) => void viewReceived.push(event.data));
    const errors: SandboxRelayProtocolErrorEvent[] = [];

    new SandboxRelay({
      host: hostLink.leftSide,
      view: viewLink.rightSide,
      onProtocolError: (event) => errors.push(event),
    });
    // The bridge exists but has not called connect() yet — the view has not initialized.
    new McpAppBridge({
      target: viewLink.leftSide.target,
      source: viewLink.leftSide.source,
      appInfo: { name: 'sandboxed-view', version: '1.0.0' },
    });

    hostLink.rightSide.target.postMessage(
      { jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: {} } },
      '*',
    );

    expect(viewReceived).toEqual([{ jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: {} } }]);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.error.message).toContain('before it initialized');
  });
});
