# Personalization

You have person-owned preferences — density, whether payloads are expanded,
which columns are hidden — and you want them applied to a declaratively
rendered surface without letting the agent set them. This page describes the
resolver contract, where its result is validated, and where it lands relative
to the props the payload authored.

## The contract

```ts
const runtime = createA2UIRuntime({
  catalog: toA2UICatalog(getCatalog()),
  personalizationResolver: ({ componentType }) =>
    componentType === 'ToolCallCard'
      ? { showPayloads: true, defaultExpanded: true }
      : undefined,
});
```

The resolver is `(request) => Record<string, unknown> | undefined`. Its request
carries `surfaceId`, `componentId`, `componentType`, `catalogId` and
`basePath`, so a preference can be scoped to a component type, to one node, or
to one element of a repeated template. Returning `undefined` means "no stored
preference", which is not an error.

## When it is called

The runtime calls the resolver while building a node's render context, so once
per node per render, and only through `renderSurface`. `resolveSurface`, the
inspection path, does not consult it. The resolver is called only for a
component whose definition declares a personalization schema; an entry that
opted out with `null` never reaches it and always resolves to `{}`.

The schema used is the one belonging to the surface's own catalog ID. With a
catalog registry, two versions of the same component name keep their own
personalization contracts.

## Validation and fallback

The resolver's result is never trusted as-is. It is parsed with the component's
personalization schema, which also supplies defaults for absent fields:

| Outcome | Result |
|---|---|
| Result parses | The parsed value, defaults filled in, is used. |
| Result fails the schema | The schema's own defaults are used instead. |
| Resolver returns `undefined` | The schema's own defaults are used. |
| Resolver throws | The exception is swallowed; the schema's defaults are used. |

A preference provider therefore cannot make an otherwise valid surface fail to
render, and a stale or malformed stored preference degrades to the designed
default rather than to an error state.

## Where it is applied

The catalog adapter merges the resolved values over the authored props just
before calling the entry's renderer, so personalization wins on any field the
two share. That ordering is the whole point: the payload describes what the
component is showing, the host decides how this person sees it.

Because personalization fields are not part of a component's props schema, a
payload that tries to write one is rejected as an unknown prop. `ToolCallCard`
is the worked example — `showPayloads` and `defaultExpanded` both default to
`false`, and only the host can turn them on. See [Security](security.md).

## Related

- [Component personalization](../components/personalization.md)
- [Catalog mapping](catalog-mapping.md)
- [Security](security.md)
- [`packages/a2ui/src/catalog.ts`](../../packages/a2ui/src/catalog.ts)
