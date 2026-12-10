# Catalog mapping

You want to expose the component catalog to declarative payloads, and you need
to know exactly what a payload can see. `toA2UICatalog` converts the
protocol-neutral catalog entries into the definition map the runtime renders
through. The mapping is deliberately narrow: it carries the four facts a
declarative renderer needs and leaves everything else behind.

```ts
import { getCatalog } from '@ahling_dev/agent-ui-core';
import { toA2UICatalog } from '@ahling_dev/agent-ui-a2ui';

const catalog = toA2UICatalog(getCatalog());
```

`toA2UICatalogDefinition(entry)` does the same for a single entry, and is what
you use to expose a hand-picked subset rather than the whole registry.

## What a definition carries

Each entry becomes an `A2UIComponentDefinition`, keyed by the entry's catalog
`name` — `ToolCallCard`, not the custom-element tag `aui-tool-call-card`.
That is the name a payload writes in `component`.

| Catalog entry field | In the definition | Why |
|---|---|---|
| `name` | as the map key | A2UI addresses components by name. |
| `props` | `props` | The Zod schema that validates authored props. |
| `description` | `description` | Prompt surface; the model reads it. |
| `acceptsChildren` | `acceptsChildren` | Whether declarative children may be projected. |
| `personalization` | `personalization`, only when the entry declares one | Host-owned preferences; `null` opts out and the key is omitted. |
| `render` | `render`, wrapped | Renders resolved props, children, dispatch, context. |
| `tagName`, `elementProperties`, `events`, `parts`, `states`, `preview`, `deprecated` | not exposed | Controlled-mode and tooling contracts, not wire surface. |

Children never arrive as a prop. The definition's renderer receives a
`children(id)` callback and resolves child nodes by reference, which is what
keeps a payload from inlining component trees.

## The render context

When the runtime renders a node it passes an `A2UIRenderContext` alongside the
props. The context is host-derived, never payload-authored:

| Field | Meaning |
|---|---|
| `surfaceId`, `componentId` | The node's identity within the runtime. |
| `basePath` | The data-model scope, which differs per repeated template element. |
| `theme` | The surface theme, when one was created with the surface. |
| `personalization` | The resolved, schema-validated person-owned values. |
| `accessibility` | Resolved `label`, `description`, `hidden`, `live`. |
| `attributes` | The safe attribute form of that accessibility metadata. |
| `liveRegionMode` | Host-owned `standalone` or `delegated` announcement policy. |

With a context present, the definition wraps the entry's output in one host
element carrying `data-a2ui-root`, `data-a2ui-surface`, `data-a2ui-component`,
`data-a2ui-base-path`, `data-a2ui-theme` (the theme as JSON), and whichever of
`aria-label`, `aria-description`, `aria-hidden` and `aria-live` were resolved.
When the runtime is constructed with `liveRegionOwnership: 'host'`, the wrapper
also carries `data-aui-live-region-owner="host"`. `SurfaceElement`
descendants then suppress their own channels. The field comes from runtime
construction, not from the model-authored payload.
Without a context — a direct call outside the runtime — the entry's output is
returned unwrapped. Personalization is merged over the authored props inside
this wrapper, which is why it always wins; see
[Personalization](personalization.md).

## Catalog identity

A surface declares a `catalogId`, and the runtime resolves the definitions for
that ID. The core catalog is `aui://agent-ui/v1`, exported as `CATALOG_ID`.
Entries and props stay additive within one ID; renaming or removing anything
mints a new one. Pass `catalogs` to the runtime to serve several IDs at once —
each ID owns its own definition map, so two versions of the same component name
can be live without one leaking into the other.

## Validating a catalog

`validateA2UICatalog(catalog)` returns a list of human-readable problems, empty
when the catalog is well formed, and never throws — including for a non-object
input. It checks that every definition has a Zod object props schema, a boolean
`acceptsChildren`, an optional nullable object personalization schema, a
non-empty description, and a renderer. The schema is checked structurally
rather than by module identity, so a definition built from a differently
bundled copy of Zod is still accepted. `a2uiCatalogSchema` and
`a2uiComponentDefinitionSchema` expose the same checks as schemas. The runtime
runs this validation for every catalog at construction and throws on failure,
so an invalid catalog can never reach a payload.

## Related

- [Runtime](runtime.md)
- [Personalization](personalization.md)
- [Component catalog](../components/catalog.md)
- [`packages/a2ui/src/catalog.ts`](../../packages/a2ui/src/catalog.ts)
