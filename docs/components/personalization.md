# Personalization

For anyone applying a person's preferences to a surface, and for anyone
authoring a component that has preferences worth honouring. Personalization is
per-component and schema-bound: a person picks a value the component declared,
never raw CSS or arbitrary markup. This page answers "where do preferences
live, who is allowed to set them, and how do they relate to the token axes?"

## Every entry makes an explicit choice

`personalization` is a Zod object schema, or `null` to opt out. It is never
omitted: `defineComponent` checks for the field's presence at runtime with
`Object.hasOwn`, so a cast that bypasses the type checker still fails.

```ts
personalization: z.object({
  showTrend: z.boolean().describe('Whether this person wants the sparkline shown at all.'),
  compactValue: z
    .boolean()
    .describe('Whether this person wants large figures abbreviated (1.2M) rather than written in full.'),
}),
```

Every personalization prop needs its own `.describe()`, enforced both by
`defineComponent` and by `tools/guards/personalization.test.ts`. A component
with nothing to personalize writes `personalization: null` — the generator's
scaffold does exactly that.

## Preferences are properties, not styles

A personalization field is forwarded to the element like any other value, so it
must appear in `elementProperties` too. In `catalog.json` those properties are
tagged `source: "personalization"` rather than `source: "props"`, which is how
a consumer tells a person's preference apart from an authored prop.

| Component | Fields |
|---|---|
| `StatTile` | `showTrend`, `compactValue` |
| `DataGrid` | `hiddenColumns`, `columnOrder`, `density` |
| `ToolCallCard` | `defaultExpanded`, `showPayloads` |
| `SurfaceShell` | `preferredDisplayMode` |

A partial preference is safe by construction: `DataGrid` keeps unranked columns
in their authored order after the ranked ones, so one dragged column never
scrambles the rest.

## Who may set them

The host, and only the host. In declarative mode the A2UI runtime takes a
`personalizationResolver` the host supplies; an A2UI payload cannot set
personalization fields itself.

```ts
const a2ui = createA2UIRuntime({
  catalog: toA2UICatalog(getCatalog()),
  personalizationResolver: ({ componentType }) => readPersonPreferences(componentType),
});
```

The resolver's result is validated against the entry's own personalization
schema and applied **after** the authored props, so a person's preference wins
over a model's choice while still being unable to express anything the schema
does not allow. Details are in [`../a2ui/README.md`](../a2ui/README.md).

In controlled mode the host sets the same properties directly, which is the
same contract without the resolver.

## Component preferences and token axes

Two different layers, both constrained to declared values:

| Layer | Scope | Declared in |
|---|---|---|
| Component personalization | One component's own behaviour — a hidden column, an abbreviated figure. | The entry's `personalization` schema. |
| Token style axes | The whole surface's appearance. | `STYLE_AXES` in `packages/tokens`: `theme`, `accent`, `density`, `textScale`, `motion`, `fontFamily`, `colorblind`. |

The token layer derives every dependent token from the axis value, which is why
no preference can produce an unreadable surface — `tools/guards/contrast.test.ts`
proves that across the reachable axis combinations. A tenant policy can lock an
axis, and a locked axis cannot be overridden. See
[`../tokens/personalization.md`](../tokens/personalization.md).

`DataGrid.density` and the `density` token axis are separate settings with the
same word: the first packs table rows, the second scales the spacing scale.

## Related

- [The catalog](catalog.md) — where the schema is declared and validated.
- [Token personalization](../tokens/personalization.md) — the axes and the tenant policy.
- [Declarative mode (A2UI)](../a2ui/README.md) — the resolver in context.
- [`packages/tokens/src/personalization.ts`](../../packages/tokens/src/personalization.ts)
