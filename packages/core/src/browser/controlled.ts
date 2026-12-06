import { Effect } from 'effect';

interface Binding {
  readonly load: () => Promise<unknown>;
  readonly properties: readonly string[];
  readonly events: readonly string[];
}

interface MountOptions {
  readonly parent: HTMLElement;
  readonly fallback?: string;
  readonly props: Readonly<Record<string, unknown>>;
  readonly on?: Readonly<Record<string, EventListener>>;
}

function bindProperties(element: HTMLElement, binding: Binding) {
  const defaults = new Map<string, unknown>();
  return (values: MountOptions['props']) => {
    for (const key of Object.keys(values)) {
      if (!binding.properties.includes(key)) throw new TypeError('Unknown catalog property: ' + key);
    }
    for (const [key, value] of defaults) {
      if (!Object.hasOwn(values, key)) Reflect.set(element, key, value);
    }
    for (const [key, value] of Object.entries(values)) {
      if (!defaults.has(key)) defaults.set(key, Reflect.get(element, key));
      Reflect.set(element, key, value);
    }
  };
}

export function mountBinding(tag: string, binding: Binding, options: MountOptions) {
  return Effect.gen(function* () {
    const doc = options.parent.ownerDocument;
    const marker = doc.createTextNode(options.fallback ?? '');
    const element = doc.createElement(tag);
    const listeners = new AbortController();
    yield* Effect.acquireRelease(
      Effect.sync(() => options.parent.append(marker)),
      () => Effect.sync(() => {
        listeners.abort();
        marker.remove();
        element.remove();
      }),
    );
    yield* Effect.tryPromise(() => binding.load());
    return yield* Effect.try(() => {
      const registry = doc.defaultView?.customElements;
      if (!registry?.get(tag)) throw new Error('Element is unavailable: ' + tag);
      registry.upgrade(element);
      const apply = bindProperties(element, binding);
      const update = (props: MountOptions['props']) => {
        listeners.signal.throwIfAborted();
        apply(props);
      };
      update(options.props);
      for (const [name, listener] of Object.entries(options.on ?? {})) {
        if (!binding.events.includes(name)) throw new TypeError('Unknown catalog event: ' + name);
        element.addEventListener(name, listener, { signal: listeners.signal });
      }
      marker.replaceWith(element);
      return {
        element, update,
        focus(preventScroll = false) {
          if (listeners.signal.aborted || !element.isConnected) return false;
          element.focus({ preventScroll });
          return doc.activeElement === element || Boolean(element.shadowRoot?.activeElement);
        },
      };
    });
  });
}
