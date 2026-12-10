// @vitest-environment node
import { Deferred, Effect, Exit, Fiber, ManagedRuntime, Stream } from 'effect';
import { describe, expect, it, vi } from 'vitest';
import { McpAppSurface } from './effect.js';
import { parseJsonRpcMessage, type JsonRpcRequest } from './protocol.js';
import { MCP_APPS_PROTOCOL_VERSION, type JsonObject, type JsonValue } from './types.js';

const safeAreaInsets = { top: 12, right: 0, bottom: 8, left: 0 };

function fakeHost(hostCapabilities: JsonObject = {}) {
  const { port1, port2 } = new MessageChannel();
  const removeListener = vi.spyOn(port1, 'removeEventListener');
  const runtime = ManagedRuntime.make(McpAppSurface.layer({
    target: { postMessage: (message) => { port1.postMessage(message); } },
    source: port1,
    expectedSource: null,
    allowedOrigins: [''],
    appInfo: { name: 'effect-app', version: '1.0.0' },
    appCapabilities: { availableDisplayModes: ['inline', 'fullscreen'] },
  }));
  port1.start();
  port2.start();
  const viewNotifications = vi.fn();
  port2.addEventListener('message', (event: MessageEvent<unknown>) => {
    const message = parseJsonRpcMessage(event.data);
    if (message?.kind === 'notification') viewNotifications(message);
  });

  function request(method: string): Promise<JsonRpcRequest> {
    return new Promise((resolve) => {
      function receive(event: MessageEvent<unknown>) {
        const message = parseJsonRpcMessage(event.data);
        if (message?.kind !== 'request' || message.method !== method) return;
        port2.removeEventListener('message', receive);
        resolve(message);
      }
      port2.addEventListener('message', receive);
    });
  }

  function respond({ id }: JsonRpcRequest, result: JsonValue) {
    port2.postMessage({ jsonrpc: '2.0', id, result });
  }

  function notify(method: string, params: JsonObject) {
    port2.postMessage({ jsonrpc: '2.0', method: `ui/notifications/${method}`, params });
  }

  const initialize = request('ui/initialize');
  const surface = runtime.runPromise(McpAppSurface);
  return {
    runtime, surface, initialize, request, respond, notify, removeListener, viewNotifications,
    async rejectInitialization() {
      const { id } = await initialize;
      port2.postMessage({ jsonrpc: '2.0', id, error: { code: -32603, message: 'Host unavailable' } });
    },
    async connect() {
      respond(await initialize, {
        protocolVersion: MCP_APPS_PROTOCOL_VERSION,
        hostInfo: { name: 'fake-host', version: '1.0.0' },
        hostCapabilities,
        hostContext: { theme: 'dark', availableDisplayModes: ['inline', 'fullscreen'] },
      });
      const service = await surface;
      await runtime.runPromise(service.initialized);
      return service;
    },
    async close() {
      await runtime.dispose();
      port1.close();
      port2.close();
    },
  };
}

describe('McpAppSurface', () => {
  it('streams shell state, merged context, safe areas, and negotiated display mode', async () => {
    const host = fakeHost();
    try {
      const surface = await host.surface;
      const ready = await Effect.runPromise(Deferred.make<undefined>());
      const stream = host.runtime.runFork(surface.changes.pipe(
        Stream.tap(() => Deferred.succeed(ready, undefined)),
        Stream.take(10),
        Stream.runCollect,
      ));
      await Effect.runPromise(Deferred.await(ready));
      await host.connect();

      const dimensions = { width: 640, maxHeight: 480 };
      host.notify('host-context-changed', { safeAreaInsets, containerDimensions: dimensions });
      host.notify('tool-input-partial', { arguments: { query: 'a' } });
      host.notify('tool-input', { arguments: { query: 'abc' } });
      host.notify('tool-result', { structuredContent: { total: 3 } });
      host.notify('tool-cancelled', { reason: 'Cancelled by host' });
      host.notify('tool-result', { isError: true });
      host.notify('host-context-changed', { locale: 'en-US' });
      const modeRequest = host.request('ui/request-display-mode');
      const mode = host.runtime.runPromise(surface.requestDisplayMode('fullscreen'));
      host.respond(await modeRequest, { mode: 'fullscreen' });
      expect(await mode).toBe('fullscreen');

      const snapshots = await Effect.runPromise(Fiber.join(stream));
      expect(snapshots.map(({ state }) => state)).toEqual([
        'loading', 'loading', 'loading', 'streaming', 'loading',
        'ready', 'empty', 'error', 'error', 'error',
      ]);
      expect(snapshots[0]).toMatchObject({ displayMode: 'inline', hostContext: undefined });
      expect(snapshots[3]).toMatchObject({ toolInput: { arguments: { query: 'a' } } });
      expect(snapshots[5]).toMatchObject({
        toolInput: { arguments: { query: 'abc' } },
        toolResult: { structuredContent: { total: 3 } },
      });
      expect(snapshots[6]).toMatchObject({ reason: 'Cancelled by host' });
      const current = await host.runtime.runPromise(surface.current);
      expect(current).toBe(snapshots.at(-1));
      expect(current).toMatchObject({
        displayMode: 'fullscreen',
        availableDisplayModes: ['inline', 'fullscreen'],
        safeAreaInsets,
        containerDimensions: dimensions,
        hostContext: { displayMode: 'fullscreen', theme: 'dark', locale: 'en-US', safeAreaInsets },
      });
    } finally {
      await host.close();
    }
  });

  it('publishes offline and preserves an RPC failure from initialization', async () => {
    const host = fakeHost();
    try {
      const surface = await host.surface;
      await host.rejectInitialization();
      const error = await host.runtime.runPromise(Effect.flip(surface.initialized));
      expect(error).toMatchObject({ _tag: 'RpcError', code: -32603, message: 'Host unavailable' });
      expect(await host.runtime.runPromise(surface.current)).toMatchObject({
        state: 'offline', reason: 'Host unavailable', hostContext: undefined,
      });
    } finally {
      await host.close();
    }
  });

  it('fails with a tagged error for an unavailable host capability', async () => {
    const host = fakeHost();
    try {
      const surface = await host.connect();
      const error = await host.runtime.runPromise(Effect.flip(surface.openLink('https://example.com')));
      expect(error).toMatchObject({ _tag: 'CapabilityUnavailableError', capability: 'openLinks' });
    } finally {
      await host.close();
    }
  });

  it('reconciles a late display reply without resuming the interrupted request', async () => {
    const host = fakeHost();
    try {
      const surface = await host.connect();
      const modeRequest = host.request('ui/request-display-mode');
      const pending = host.runtime.runFork(surface.requestDisplayMode('fullscreen'));
      const request = await modeRequest;

      await Effect.runPromise(Fiber.interrupt(pending));
      expect(Exit.hasInterrupts(await Effect.runPromise(Fiber.await(pending)))).toBe(true);
      host.respond(request, { mode: 'fullscreen' });

      const pingRequest = host.request('ping');
      const ping = host.runtime.runPromise(surface.ping());
      host.respond(await pingRequest, {});
      await ping;
      expect(await host.runtime.runPromise(surface.current)).toMatchObject({ displayMode: 'fullscreen' });
    } finally {
      await host.close();
    }
  });

  it('keeps the latest snapshot when a subscriber falls behind', async () => {
    const host = fakeHost();
    try {
      const surface = await host.connect();
      const ready = await Effect.runPromise(Deferred.make<undefined>());
      const resume = await Effect.runPromise(Deferred.make<undefined>());
      const stream = host.runtime.runFork(surface.changes.pipe(
        Stream.take(2),
        Stream.tap((snapshot) => snapshot.hostContext?.locale === undefined
          ? Deferred.succeed(ready, undefined).pipe(Effect.andThen(Deferred.await(resume)))
          : Effect.void),
        Stream.runCollect,
      ));
      await Effect.runPromise(Deferred.await(ready));
      host.notify('host-context-changed', { locale: 'en-US' });
      host.notify('host-context-changed', { locale: 'es-MX' });
      host.notify('host-context-changed', { locale: 'fr-CA' });

      const pingRequest = host.request('ping');
      const ping = host.runtime.runPromise(surface.ping());
      host.respond(await pingRequest, {});
      await ping;
      await Effect.runPromise(Deferred.succeed(resume, undefined));

      const snapshots = await Effect.runPromise(Fiber.join(stream));
      expect(snapshots.map((snapshot) => snapshot.hostContext?.locale)).toEqual([undefined, 'fr-CA']);
    } finally {
      await host.close();
    }
  });

  it('sends cancellation for an interrupted tool call and tolerates a late host reply', async () => {
    const host = fakeHost({ serverTools: {} });
    try {
      const surface = await host.connect();
      const toolRequest = host.request('tools/call');
      const pending = host.runtime.runFork(surface.callTool('lookup'));
      const request = await toolRequest;

      await Effect.runPromise(Fiber.interrupt(pending));
      expect(Exit.hasInterrupts(await Effect.runPromise(Fiber.await(pending)))).toBe(true);
      host.respond(request, { content: [{ type: 'text', text: 'late result' }] });

      const pingRequest = host.request('ping');
      const ping = host.runtime.runPromise(surface.ping());
      host.respond(await pingRequest, {});
      await ping;
      expect(host.viewNotifications).toHaveBeenCalledWith({
        kind: 'notification',
        method: 'notifications/cancelled',
        params: { requestId: request.id },
      });
    } finally {
      await host.close();
    }
  });

  it('disconnects the bridge and stops the stream when the runtime disposes', async () => {
    const host = fakeHost();
    try {
      const surface = await host.connect();
      const stream = host.runtime.runFork(Stream.runDrain(surface.changes));
      const pingRequest = host.request('ping');
      const pending = Effect.runFork(Effect.flip(surface.ping()));
      await pingRequest;

      await host.runtime.dispose();

      expect(host.removeListener).toHaveBeenCalledWith('message', expect.any(Function));
      expect(await Effect.runPromise(Fiber.join(pending))).toMatchObject({ _tag: 'DisconnectedError' });
      expect(Exit.hasInterrupts(await Effect.runPromise(Fiber.await(stream)))).toBe(true);
    } finally {
      await host.close();
    }
  });

  it('releases a bridge that is still negotiating when the runtime disposes', async () => {
    const host = fakeHost();
    try {
      const surface = await host.surface;
      await host.initialize;
      await host.runtime.dispose();

      expect(host.removeListener).toHaveBeenCalledWith('message', expect.any(Function));
      expect(Exit.hasInterrupts(await Effect.runPromiseExit(surface.initialized))).toBe(true);
    } finally {
      await host.close();
    }
  });
});
