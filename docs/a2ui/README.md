# Declarative mode: A2UI

A2UI is the declarative delivery mode of this framework, shipped as
[`@ahling_dev/agent-ui-a2ui`](../../packages/a2ui/README.md). The agent does not
call component APIs; it sends JSON messages — `createSurface`,
`updateComponents`, `updateDataModel`, `deleteSurface` — and a host-owned
runtime renders them through the same Lit catalog the controlled mode uses. A
message names a catalog component and its declared props, nothing else: it
cannot select code, a URL, or a .NET method. The runtime keeps retained state
per surface, resolves data bindings against that surface's data model, and
routes a component's declared action to a handler the host registered by name.
No A2UI software development kit (SDK) type crosses the package boundary; the
wire vocabulary is parsed into framework-owned operations at one place.

## You want to…

| You want to… | Page |
|---|---|
| Render your first surface end to end | [Quick start](quick-start.md) |
| Know which wire messages and versions are accepted | [Messages](messages.md) |
| Understand surfaces, bindings, rendering, actions | [Runtime](runtime.md) |
| Expose the component catalog to a payload | [Catalog mapping](catalog-mapping.md) |
| Apply person-owned preferences safely | [Personalization](personalization.md) |
| Review what a payload can and cannot reach | [Security](security.md) |
| Host a surface from Effect | [Effect surface](effect.md) |
| Look up an export's signature | [Reference](reference.md) |

## The pages

1. [Quick start](quick-start.md) — build a catalog, create a surface, render it, receive an action.
2. [Messages](messages.md) — the accepted wire messages, versions `v0.9`, `v0.9.1`, `v1.0`, and what is rejected.
3. [Runtime](runtime.md) — surfaces, retained state, bindings, rendering, action dispatch, limits.
4. [Catalog mapping](catalog-mapping.md) — how a catalog entry becomes an A2UI definition and what is left behind.
5. [Personalization](personalization.md) — the host-owned resolver contract and where its result is applied.
6. [Security](security.md) — the bounds between an untrusted payload and a rendered component.
7. [Effect surface](effect.md) — scoped browser mounting and action delivery.
8. [Reference](reference.md) — every public export with its signature.

## Vocabulary

| Term | Meaning here |
|---|---|
| **Surface** | One retained render tree plus its data model, keyed by `surfaceId`. |
| **Catalog** | A map of component name to definition, produced by `toA2UICatalog`. |
| **Catalog ID** | The identity a surface declares; the core catalog is `aui://agent-ui/v1`. |
| **Node** | One component instance in a surface, keyed by its `id`; the tree starts at `root`. |
| **Binding** | `{ "path": "/pointer" }` in a prop, resolved against the surface data model. |
| **Action** | A node's declared `event` or `functionCall`, routed to a host handler by name. |
| **Operation** | The framework-owned message shape a wire message is parsed into. |

## Related

- [Documentation home](../README.md)
- [Component catalog](../components/README.md)
- [Embedded mode: MCP Apps](../mcp-apps/README.md)
- [Contributing](../contributing/README.md)
