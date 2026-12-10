import { Effect } from 'effect';
import { CATALOG_ID } from '@ahling_dev/agent-ui-core';
import { mountControlled } from '@ahling_dev/agent-ui-core/controlled';
import '@ahling_dev/agent-ui-core/browser/agent-ui-elements';
import { mountEffectSurface } from '@ahling_dev/agent-ui-a2ui/effect-surface';
import { consumeEffectStream } from '@ahling_dev/agent-ui-ag-ui/effect-stream';
import { createAgentRunStore } from '@ahling_dev/agent-ui-ag-ui';
import { connectMcpApp } from '@ahling_dev/agent-ui-mcp-apps/effect-host';

function check(value, message) {
  if (!value) throw new Error(message);
}

async function controlled() {
  let count = 0;
  const mutations = [];
  const observer = new MutationObserver(records => mutations.push(...records));
  observer.observe(document.body, { childList: true });
  const handle = await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const button = yield* mountControlled('aui-button', {
      parent: document.body, fallback: 'Loading control', props: { label: 'Continue', state: 'ready', disabled: true },
      on: { 'aui-button-activated': () => { count++; } },
    });
    button.update({ label: 'Next', state: 'ready' });
    yield* Effect.promise(() => button.element.updateComplete);
    check(!button.element.disabled && button.focus(true), 'prop reset and focus');
    button.element.shadowRoot.querySelector('button').click();
    check(count === 1, 'typed event');
    return button;
  })));
  mutations.push(...observer.takeRecords());
  observer.disconnect();
  const additions = mutations.flatMap(record => [...record.addedNodes]);
  check(additions[0]?.textContent === 'Loading control' && additions[1] === handle.element, 'fallback before upgrade');
  check(!handle.element.isConnected && !handle.focus(), 'controlled teardown');
  handle.element.dispatchEvent(new CustomEvent('aui-button-activated'));
  check(count === 1, 'detached event listener');
}

function nodes(version, name, label) {
  const event = version === '1.0' ? { name, userMessage: { '@path': '/message' } } : { name };
  return { version, updateComponents: { surfaceId: 'review', components: [
    { id: 'root', component: 'SurfaceShell', state: 'ready', displayMode: 'inline', children: ['accept'] },
    { id: 'accept', component: 'Button', state: 'ready', label, action: { event } },
  ] } };
}

async function surface(version) {
  const element = document.body.appendChild(document.createElement('section'));
  const started = Promise.withResolvers();
  let cancelled = false;
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const host = yield* mountEffectSurface({
      element, surfaceId: 'review', acceptedVersions: [version], allowedActions: ['accept'],
      onAction: envelope => Effect.gen(function* () {
        check(envelope.action.name === 'accept', 'allowlisted callback');
        if (version === '1.0') {
          check(envelope.version === '1.0' && envelope.action.userMessage === 'Review confirmed', 'final 1.0 action');
        }
        started.resolve();
        yield* Effect.never;
      }).pipe(Effect.ensuring(Effect.sync(() => { cancelled = true; }))),
    });
    const data = version === '1.0' ? { dataModel: { message: 'Review confirmed' } } : {};
    const create = { version, createSurface: { surfaceId: 'review', catalogId: CATALOG_ID, ...data } };
    check((yield* host.applyJson(JSON.stringify(create))).accepted, 'create ' + version);
    const denied = yield* host.apply(nodes(version, 'denied', 'Blocked'));
    check(!denied.accepted, 'unlisted action');
    const applied = yield* host.apply(nodes(version, 'accept', 'Continue'));
    check(applied.renderable, JSON.stringify(applied));
    const original = element.querySelector('aui-button');
    yield* host.apply(nodes(version, 'accept', 'Next'));
    check(original === element.querySelector('aui-button') && original.label === 'Next', 'A2UI identity');
    yield* Effect.promise(() => original.updateComplete);
    original.shadowRoot.querySelector('button').click();
    yield* Effect.promise(() => started.promise);
  })));
  check(cancelled && element.childElementCount === 0, 'surface callback finalizer and DOM cleanup');
  element.remove();
}

async function stream(fixture) {
  const body = fixture.events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join('');
  const result = await Effect.runPromise(consumeEffectStream(new Response(body), createAgentRunStore()));
  const store = createAgentRunStore();
  store.dispatchMany(fixture.events);
  check(JSON.stringify(result.snapshot) === JSON.stringify(store.getSnapshot()), 'SSE fixture parity');
  const partial = await Effect.runPromise(consumeEffectStream(new Response(body.split('\n\n')[0]), createAgentRunStore()));
  check(partial.truncated, 'unexpected end of stream');
  const reading = Promise.withResolvers();
  let released = false;
  const response = new Response(new ReadableStream({
    pull() { reading.resolve(); },
    cancel() { released = true; },
  }, { highWaterMark: 0 }));
  const lifetime = new AbortController();
  const interrupted = Effect.runPromiseExit(consumeEffectStream(response, createAgentRunStore()), { signal: lifetime.signal });
  await reading.promise;
  lifetime.abort();
  await interrupted;
  check(released, 'interrupt cancels reader');
}

async function bridge() {
  const listeners = new Set();
  const connecting = Promise.withResolvers();
  const lifetime = new AbortController();
  const result = Effect.runPromiseExit(Effect.scoped(connectMcpApp({
    appInfo: { name: 'Consumer', version: '1' },
    source: {
      addEventListener: (_, listener) => listeners.add(listener),
      removeEventListener: (_, listener) => listeners.delete(listener),
    },
    target: { postMessage: () => connecting.resolve() },
  })), { signal: lifetime.signal });
  await connecting.promise;
  check(listeners.size === 1, 'bridge listener');
  lifetime.abort();
  await result;
  check(listeners.size === 0, 'interrupted negotiation detaches listener');
}

globalThis.proveHosts = async fixture => {
  await controlled();
  await surface('v0.9');
  await surface('v0.9.1');
  await surface('1.0');
  await stream(fixture);
  await bridge();
};

globalThis.hostWidget = (content, signal) => Effect.runPromiseExit(Effect.scoped(Effect.gen(function* () {
  yield* mountControlled('aui-app-host', {
    parent: document.body,
    props: { resourceUri: content.uri, appName: 'Widget', state: 'ready', appDocument: content.text },
  });
  yield* Effect.never;
})), { signal });
