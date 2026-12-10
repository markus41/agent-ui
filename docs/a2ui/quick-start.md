# Quick start: a declarative surface

You have an agent that emits A2UI messages and you want them rendered by this
framework's components. Four steps: build a catalog from the entries you
registered, construct a runtime, apply the messages, render the surface. This
page shows the smallest complete path, using `v0.9`, the default protocol line.

The [current upstream specification](https://a2ui.org/specification/v1.0-a2ui/) uses `"version": "1.0"`. If your producer emits that format, use the [final-wire example](messages.md#the-envelope) and opt in with `acceptedVersions: ['1.0']`.

## 1. Build the catalog

Importing a component's subpath registers it; `getCatalog()` returns every
registered entry, and `toA2UICatalog` keys them by catalog name.

```ts
import { CATALOG_ID, getCatalog } from '@ahling_dev/agent-ui-core';
import '@ahling_dev/agent-ui-core/components/button';
import { createA2UIRuntime, toA2UICatalog } from '@ahling_dev/agent-ui-a2ui';

const runtime = createA2UIRuntime({
  catalog: toA2UICatalog(getCatalog()),
  actions: {
    'open-notes': ({ action }) => showNotes(action.context),
  },
  personalizationResolver: ({ componentType }) => readPreferences(componentType),
});
```

`catalogId` defaults to the core catalog's `CATALOG_ID`
(`aui://agent-ui/v1`), which is the value a payload must declare. `actions`
is the complete set of host capabilities a payload can reach; a name absent
from it is rejected. `personalizationResolver` is optional and host-owned —
see [Personalization](personalization.md).

## 2. Apply the messages

`applyAll` applies a batch and notifies subscribers once. Each result is
atomic: a rejected message leaves the previous surface state untouched.

```ts
const results = runtime.applyAll([
  {
    version: 'v0.9',
    createSurface: { surfaceId: 'assistant', catalogId: CATALOG_ID },
  },
  {
    version: 'v0.9',
    updateDataModel: {
      surfaceId: 'assistant',
      path: '/notes',
      value: { id: 'notes-1', title: 'Open release notes' },
    },
  },
  {
    version: 'v0.9',
    updateComponents: {
      surfaceId: 'assistant',
      components: [
        {
          id: 'root',
          component: 'Button',
          label: { path: '/notes/title' },
          state: 'ready',
          action: {
            event: { name: 'open-notes', context: { noteId: { path: '/notes/id' } } },
          },
        },
      ],
    },
  },
]);

const rejected = results.flatMap((result) => (result.ok ? [] : result.errors));
```

`{ path: '/notes/title' }` is a data binding, resolved against that surface's
data model. `action.event.name` must match a key of the `actions` map you
passed in step 1. The tree's entry point is always the node whose `id` is
`root`.

## 3. Render

`renderSurface` returns the Lit template result for the surface, or
`undefined` when the surface does not exist or is not renderable.

```ts
import { render } from 'lit';

const output = runtime.renderSurface('assistant');
if (output !== undefined) render(output as Parameters<typeof render>[0], mountPoint);
```

A host that emits its own `--a2ui-*` variables can map them onto the framework
cascade with the A2UI token adapter; see [token adapters](../tokens/adapters.md).

Re-render on change by subscribing:

```ts
const unsubscribe = runtime.subscribe(() => {
  render(runtime.renderSurface('assistant') as Parameters<typeof render>[0], mountPoint);
});
```

## 4. Receive the action

The rendered component's own event reaches the runtime, which resolves the
node's declared context and calls your handler with an action envelope:

```ts
{
  version: 'v0.9',
  action: {
    name: 'open-notes',
    surfaceId: 'assistant',
    sourceComponentId: 'root',
    timestamp: '2026-08-24T00:00:00.000Z',
    context: { noteId: 'notes-1', event: { label: 'Open release notes' } },
  },
}
```

The component's own event detail arrives under `context.event`. Dispatch is
also callable directly with `dispatchNodeAction(surfaceId, componentId, detail)`.

If a tool needs consent, put the approval controls in the host's light DOM. [Consent boundary](../components/consent-boundary.md)

## Next

- Which messages and versions are accepted: [Messages](messages.md).
- What the runtime retains, and every limit: [Runtime](runtime.md).
- What a payload can never do: [Security](security.md).

## Related

- [Runtime](runtime.md)
- [Catalog mapping](catalog-mapping.md)
- [Component catalog](../components/catalog.md)
- [`packages/a2ui/src/runtime.ts`](../../packages/a2ui/src/runtime.ts)
