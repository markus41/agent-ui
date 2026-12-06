# Runtime

You are hosting A2UI surfaces and need to know what the runtime retains, when
it re-renders, and how an action gets from a rendered component to your code.
`A2UIRuntime` is the retained store: it owns surfaces, applies operations
atomically, resolves bindings, renders through the catalog, and mediates every
action. It is defined in
[`runtime.ts`](../../packages/a2ui/src/runtime.ts) and constructed with
`createA2UIRuntime(options)`.

```mermaid
sequenceDiagram
    autonumber
    participant A as Agent
    participant R as A2UIRuntime
    participant C as Catalog
    participant L as Lit render
    participant H as Host code
    A->>R: apply(createSurface / updateComponents / updateDataModel)
    R->>R: validate against the surface's version and catalog
    alt rejected
        R-->>A: { ok: false, errors } — previous snapshot kept, same reference
    else applied atomically
        R-->>A: { ok: true, snapshot }
        R->>R: resolve bindings, @index, function calls
        R->>C: look up each node's definition
        C-->>R: definition (props schema, render)
        R->>L: renderSurface(surfaceId) — invalid nodes skipped, never half-rendered
        L-->>H: rendered tree
    end
    H->>R: component event → dispatchNodeAction
    R->>R: declared? allowed? actionPolicy?
    R-->>H: action subscribers, then the handler
    opt wantResponse
        H->>R: actionResponse(actionId)
        R->>R: applied at responsePath, ID never reused
    end
```

## Construction

Pass exactly one of `catalog` (a single map) or `catalogs` (a registry keyed by
catalog ID); passing both or neither throws. Every catalog is validated at
construction, and each component name must be a valid identifier. `catalogId`
defaults to the core catalog's `CATALOG_ID` and must be a key of the registry.
A registry keeps versions genuinely separate: a catalog ID is never an alias
for another version's component semantics, so surfaces created against one ID
keep rendering with it while new surfaces adopt another.

`liveRegionOwnership` defaults to `component`. Set it to `host` only when the
rendered tree sits beside one host-owned conditional live region. The runtime
marks every A2UI root as host-owned, so nested `SurfaceElement` components stay
quiet while their visible loading, streaming, empty, error, and offline truth
remains. Payloads cannot change this option.

## Surfaces

A surface is created by `createSurface` and holds a version, a catalog ID, a
`sendData` flag, an optional theme, a data model, and a map of nodes keyed by
component ID. Rules that bite in practice:

- A surface ID is unique for the runtime's whole lifetime. Deleting a surface
  does not release its ID; reuse fails with `SURFACE_EXISTS`.
- Later messages for a surface must carry the same `version` it was created
  with, or they are rejected.
- The catalog a surface declares must be registered, or `CATALOG_NOT_ALLOWED`.
- `updateComponents` merges by component ID, so incremental updates preserve
  node identity; a duplicate ID inside one update is `DUPLICATE_COMPONENT`.
- `updateDataModel` writes immutably at a JSON Pointer. The root must remain an
  object, array segments must be indices, and an index may not create a sparse
  array. Deleting inside an array splices it.
- `deleteSurface` drops the surface and any of its pending actions.

## Bindings and dynamic values

Any prop value may be a binding, `{ "path": "/pointer" }`, resolved against the
surface data model. Values may also be function calls,
`{ call, args?, catalogId?, returnType? }`, resolved through the host
`functions` map. `@index` is built in: inside a repeated template it resolves to
the current array index, plus an optional numeric `args.offset`.

Children come in three forms, all by reference — a payload never inlines a
component:

| Form | Meaning |
|---|---|
| `child: "id"` | One child node. |
| `children: ["id", …]` | An ordered list of child nodes. |
| `children: { componentId, path }` | Repeat one component per element of the bound array. |

The named slots repeat the same three forms under their own key. A repeated
template scopes its subtree: a relative binding inside it resolves against that
array element, and a dispatched action carries the same scope.

## Rendering

`resolveSurface(surfaceId)` returns a plain resolved tree — ids, types, base
paths, resolved props, accessibility, children — or `undefined` when the surface
has no `root` node. It is the inspection path and does not consult the
personalization resolver.

`renderSurface(surfaceId)` returns the renderer output for the tree, ready to
hand to Lit's `render`. A node whose resolved props fail their schema is
skipped rather than rendered half-valid, as is a node past `maxTreeDepth` or
inside a cycle. Rendering supplies each definition with the resolved props, a
`children` callback, a dispatch callback, and the render context described in
[Catalog mapping](catalog-mapping.md).

## Unknown components

`onUnknownComponent` decides what a component name the surface's catalog does
not register does to the message.

| Value | Behaviour |
|---|---|
| `'error'` (default) | The whole message fails closed with `INVALID_COMPONENT`; nothing is retained. |
| `'text-fallback'` | The node is replaced by the catalog's own `HonestState`, and the message is applied. |

The fallback is a degradation, not a rescue. The substituted node is
`HonestState` with `status: 'unavailable'` — the source exists and could not be
read, which is the truth about a component this catalog cannot draw — carrying
the unknown name in `label` and a bounded text equivalent in `unavailableCopy`:
the component name plus its literal string props, each truncated, whitespace
flattened, as text only. What the unknown node declared is dropped, not
translated: its children, named slots, action, accessibility and any
per-component `catalogId` never reach the tree, and a prop that is a binding or
a function call is never read, resolved, or echoed — only literal strings are.
The substituted node carries `fallbackFor`, the name the payload asked for, in
the snapshot.

Nothing about the security boundary moves. The rendered component is a declared
catalog entry, the text is bound as text, and if the catalog registers no
`HonestState` — or its schema rejects the substituted props — the message fails
closed exactly as under `'error'`. The `INVALID_COMPONENT` diagnostic is never
swallowed: it rides the surface snapshot's `errors` on every read, like the
other structural faults, so a host sees the payload's mistake while the person
sees an honest state instead of a blank.

## Applying and observing

`apply(input)` returns `{ ok: true, snapshot }` or
`{ ok: false, snapshot, errors }` and never throws. Application is atomic: a
rejected message leaves the previous state, and the snapshot stays
referentially identical. `applyAll(inputs)` applies a batch and notifies
subscribers once.

| Subscription | Receives |
|---|---|
| `subscribe` | The committed snapshot after any change. |
| `subscribeErrors` | The errors recorded by the most recent apply. |
| `subscribeActions` | Each action envelope, with transport metadata when the surface asked for it. |
| `subscribeFunctionResponses` | Each `v1.0` function response envelope. |

Every listener is isolated: one that throws cannot change routing, starve
another listener, or turn a committed operation into a failure.

## Actions

A node's `action` is either an `event` (a name, a declarative context, and in
`v1.0` `wantResponse` and `responsePath`) or a `functionCall`. Dispatch happens
when the rendered component fires its own event, or when you call
`dispatchNodeAction(surfaceId, componentId, detail)` directly. The runtime
resolves the declared context, merges the component's event detail under
`context.event`, and:

1. rejects an action the node never declared (`ACTION_NOT_DECLARED`);
2. rejects a name that is not a key of `actions` (`ACTION_NOT_ALLOWED`);
3. asks `actionPolicy`, which may return a boolean or `{ allowed, reason }`;
4. notifies action subscribers, then awaits the handler.

With `wantResponse`, the runtime mints an action ID, retains it pending, and
applies a later `actionResponse` at the node's `responsePath`. Pending actions
expire after `pendingActionTtlMs`, and an action ID is never reused.

Function calls follow the same shape through `functions` and `functionPolicy`.
A function handler must be synchronous; returning a promise is rejected,
because bindings resolve synchronously during render.

## Errors

Errors are `{ code, message, path, surfaceId?, componentId? }`, sorted
deterministically by path, then code, then message.

| Group | Codes |
|---|---|
| Input | `INVALID_CATALOG`, `INVALID_MESSAGE`, `INVALID_JSON`, `INVALID_PATH` |
| Components | `INVALID_COMPONENT`, `DUPLICATE_COMPONENT`, `MISSING_ROOT`, `MISSING_CHILD`, `CYCLIC_CHILDREN`, `MAX_DEPTH` |
| Surfaces | `SURFACE_EXISTS`, `SURFACE_NOT_FOUND`, `CATALOG_NOT_ALLOWED` |
| Budgets | `COMPONENT_LIMIT`, `SURFACE_LIMIT`, `RETAINED_VALUE_LIMIT`, `RETAINED_STRING_LIMIT` |
| Actions | `ACTION_NOT_DECLARED`, `ACTION_NOT_ALLOWED`, `ACTION_REJECTED` |

Structural faults such as `MISSING_ROOT`, `MISSING_CHILD` and
`CYCLIC_CHILDREN` are reported on the surface snapshot rather than failing the
message that produced them, because a later update may complete the tree. A
node substituted under `onUnknownComponent: 'text-fallback'` reports its
`INVALID_COMPONENT` the same way, for as long as the node is retained.

## Limits

Every bound is a constructor option with a fail-closed default.

| Option | Default | Bounds |
|---|---|---|
| `maxSurfaces` | 100 | Live surfaces. |
| `maxComponentsPerSurface` | 1000 | Nodes retained by one surface. |
| `maxTotalComponents` | 10000 | Nodes retained by the runtime. |
| `maxTreeDepth` | 64 | Component-graph depth. |
| `maxJsonDepth` | 64 | Depth of one incoming payload. |
| `maxJsonValues` | 100000 | Values in one incoming payload. |
| `maxRetainedJsonValues` | 1000000 | Values retained across all surfaces. |
| `maxRetainedStringBytes` | 8388608 | Retained UTF-8 string bytes. |
| `maxSeenSurfaceIds` | 10000 | Lifetime surface-ID tombstones. |
| `maxSeenActionIds` | 100000 | Lifetime action-ID tombstones. |
| `maxPendingActions` | 1000 | Actions awaiting a response. |
| `pendingActionTtlMs` | 300000 | Pending-action lifetime. |

The text a degraded node carries is bounded too, and not by an option: at most
8 props, 48 characters of prop name, 96 of prop value, 64 of component name and
1000 of copy — comfortably inside `HonestState`'s own schema maxima, so a long
hostile string meets truncation rather than a validation failure.

Aggregate budgets are checked against the candidate state, so an overflowing
update is rolled back rather than partially retained. `now` and `nextActionId`
are injectable for deterministic tests.

## Related

- [Messages](messages.md)
- [Security](security.md)
- [Catalog mapping](catalog-mapping.md)
- [`packages/a2ui/src/runtime.ts`](../../packages/a2ui/src/runtime.ts)
