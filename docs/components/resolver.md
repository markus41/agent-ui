# The catalog resolver

For anyone turning what a run *produced* into the component that renders it.
A run hands you keys, not components: the name of a tool that ran, the kind of
artifact it returned, the kind of approval it is asking a person for. The
resolver is the lookup from those keys to catalog entries. This page answers
"how do I pick a component for a tool I did not know about at build time, and
why can that lookup not be handed a renderer?"

## The rule

Every value in a resolver's configuration is the **name of a catalog entry**,
and every name is looked up in `getCatalog()`. There is no option that takes a
render function, a component class, or an alternate catalog.

That single constraint is the point of the module. The shape everyone reaches
for here is a renderer registry — a map from key to render function with a
`*` fallback — and a registry that can be handed a renderer at runtime is a
second place a component can come from. The catalog is the authorization
boundary for model-selected UI: an AG-UI or A2UI payload grants no arbitrary
HTML, CSS, script, or undeclared component. A resolver that could mint one
would quietly undo that. So it resolves *within* the catalog, and a name the
catalog does not register is unresolvable through every configuration and both
unresolved modes.

## Using it

```ts
import { createCatalogResolver } from '@ahling_dev/agent-ui-core';

const resolver = createCatalogResolver({
  byToolName: {
    'search-files': 'DataGrid',
    '*': 'ToolCallCard',
  },
  byArtifactKind: { diff: 'DiffView' },
  byApprovalKind: { '*': 'ActionCard' },
  fallback: 'ToolCallCard',
});

const entry = resolver.resolve('toolName', 'search-files'); // the DataGrid entry
```

`resolve(kind, key)` returns a `CatalogEntry` or throws. `tryResolve(kind, key)`
returns the same chain as a value — `{ resolved: true, entry, via }` or
`{ resolved: false, reason, requested }` — for a caller that would rather
degrade than catch.

The three kinds are `toolName`, `artifactKind` and `approvalKind`. An
unrecognised kind throws rather than falling back: falling back would hide the
caller's bug behind a plausible-looking component.

## Resolution order

For a given kind, in order, stopping at the first that names an entry:

1. the kind's table, at the exact key;
2. the kind's table, at `'*'`;
3. the top-level `fallback`.

Then the name is looked up in the catalog. `'*'` is an ordinary key in an
ordinary table — a wildcard match still yields a name, and that name is still
looked up. There is no path where the wildcard skips the catalog.

Tables are copied into a `Map` at construction. A plain-object lookup walks
the prototype chain, so a table read at `'constructor'` would answer with
something that is not a catalog entry at all.

## When nothing resolves

`onUnresolved` takes the two modes the A2UI runtime already settled on for an
unknown component name, including its default:

| Mode | Behaviour |
|---|---|
| `'error'` (default) | Fails closed. `resolve` throws; `tryResolve` reports `resolved: false`. |
| `'text-fallback'` | Substitutes the catalog's `HonestState` entry — a bounded text-shaped surface, not the component that was asked for. |

`'text-fallback'` is still a substitution *within* the catalog: if `HonestState`
is not registered, it fails closed exactly as `'error'` does. It never invents
a surface.

Two distinct failures are reported separately, because they need different
fixes. `'no-mapping'` means no row named anything — add a row, a `'*'` row, or
a `fallback`. `'not-in-catalog'` means the configuration named an entry and the
catalog does not register it — that is the case a renderer registry would have
rendered anyway.

## The catalog is read at resolve time

Components self-register as an import side effect, so the catalog grows as
modules load. A resolver built during application start-up and snapshotted then
would permanently fail for every component imported after it, and the failure
would read as a missing entry rather than a stale cache. So each resolution
scans the live catalog. At roughly eighty entries that is cheap, and it is the
price of never answering from a catalog that no longer exists.

## What it is not

It is not protocol-aware. A tool name is a string; which wire format delivered
it is the business of the adapter packages and stays there. It is not a
renderer, either — it returns the catalog entry, and rendering it is the
caller's job.

## Related

- [The catalog](catalog.md) — `defineComponent`, and what an entry declares.
- [The consent boundary](consent-boundary.md) — why an approval resolves to `ActionCard`.
- [Designed states](states.md) — the five states every resolved entry declares.
- [`packages/core/src/resolver/resolver.ts`](../../packages/core/src/resolver/resolver.ts)
