# The catalog

For anyone adding a component, generating something from the component set, or
consuming `catalog.json`. A catalog entry is the single declaration of what a
component is; protocol registration, embedded-app bundling, consumer bindings,
the documentation site and every guard read it rather than a hand-maintained
list. This page answers "what does an entry declare, and what may I change
without breaking a consumer?"

The catalog is versioned by one identifier, declared in
[`../../packages/core/src/manifest.ts`](../../packages/core/src/manifest.ts):

```ts
export const CATALOG_ID = 'aui://agent-ui/v1';
```

## Declaring an entry

`defineComponent(entry)` validates and returns the entry; `registerComponent`
validates again — a cast can bypass `defineComponent`, so the registry itself
is the choke point — and adds it to the process-wide registry that `getCatalog()`
returns. A duplicate `name` throws. `resetCatalog()` exists for tests only.

```ts
export const StatTileEntry = defineComponent({
  name: 'StatTile',
  tagName: 'aui-stat-tile',
  description: 'Show one headline figure with its change against the prior period. …',
  props: z.object({
    label: z.string().trim().min(1).describe('What this figure measures, e.g. "Unbilled backlog".'),
    state: z.enum(['loading', 'streaming', 'empty', 'error', 'offline', 'ready'])
      .describe('Which designed state to render.'),
  }),
  elementProperties: [
    { name: 'label', kind: 'string' },
    { name: 'state', kind: 'string' },
  ],
  events: {},
  acceptsChildren: false,
  parts: ['root', 'label', 'value', 'delta', 'spark', 'state'],
  personalization: z.object({ /* … */ }),
  states: STATE_COPY,
  preview: { props: { label: 'Net revenue retention', state: 'ready' } },
  render: ({ props }) => html`<aui-stat-tile …></aui-stat-tile>`,
});

registerComponent(StatTileEntry);
```

## What an entry declares

| Field | Meaning | Enforced at definition |
|---|---|---|
| `name` | The entry's identity, PascalCase. | Non-blank; unique in the registry. |
| `tagName` | The registered custom-element name. Never derived from `name`. | Matches `aui-<kebab>`. |
| `description` | Prompt surface a model reads. Written imperatively. | Non-blank. |
| `status` | Optional `'experimental' \| 'stable'`. Absent means `stable`. | One of the two values. |
| `a2uiEligibility` | Optional `'controlled-only' \| 'a2ui-eligible'` — whether a host may include this entry in its model-selectable A2UI catalog. Absent means `controlled-only`. | One of the two values; absence stays controlled-only. |
| `whenToUse` | Optional. When this entry is the right choice — model-facing selection metadata. | Non-blank when present. |
| `doNotUse` | Optional. When it is the wrong choice. | Non-blank when present. |
| `alternatives` | Optional entry names to use instead. | Non-empty, unique, not self; the guard requires each name to exist. |
| `props` | A Zod object schema. The model-facing prop contract. | Every top-level prop carries a `.describe()`. |
| `elementProperties` | Public Lit properties a controlled consumer may set. | camelCase, unique, described, and every `props` key appears here. |
| `events` | Custom events, keyed by a stable semantic name. | Valid `browserName`, described, every detail field described. |
| `acceptsChildren` | Whether declarative light-DOM children may be projected. | — |
| `slots` | Optional named child regions with agent-facing descriptions. | Kebab-case, unique and described. |
| `parts` | The CSS Shadow Parts a consumer may style. A public contract. | See [Events and parts](events-and-parts.md). |
| `personalization` | A Zod schema, or `null` to opt out explicitly. | Presence is a runtime check; omitting the field throws. |
| `states` | Copy for each designed state. | All five required states present, and the voice rules pass. |
| `render` | The declarative renderer for this entry. | Must be a function. |
| `preview` | Optional curated props for preview and inspection tooling. | Must satisfy the `props` schema. |
| `deprecated` | Optional `{ replacedBy, since, removeAfter }`. Deprecate; never delete. | All three non-blank; the guard requires `replacedBy` to exist and `removeAfter` to be later than `since`. |

`description` says what a component **is**; `whenToUse`, `doNotUse` and
`alternatives` say **when to pick it over a neighbour**. A model choosing
between `ApprovalCard`, `ActionCard` and `ToolCallCard` reads all three fields,
so write them as routing, not as praise. `since` and `removeAfter` are the
deprecation window — see [Deprecation window](../contributing/api-contract.md).

An `elementProperties` entry needs its own `description` only when neither
`props` nor `personalization` already describes that name — which is how a
purely controlled property such as `SurfaceShell.brandStrength` is documented.

### Property kinds

`kind` tells a non-JavaScript consumer how to carry the value.

| `kind` | Type | Set it as |
|---|---|---|
| `string` | `string` | attribute or property |
| `number` | `number` | attribute or property |
| `boolean` | `boolean` | attribute or property |
| `string-or-number` | `string \| number` | property |
| `json` | the schema's own type | property |

## What derives from it

Nothing below is written by hand.

| Artifact | Built by | Carries |
|---|---|---|
| `packages/core/dist/catalog.json` | `pnpm build:packages` | `schemaVersion`, `packageVersion`, `catalogId`, and per component: `tagName`, `modulePath`, `acceptsChildren`, named `slots`, `description`, `status` (defaulted to `stable`), `a2uiEligibility` (defaulted to `controlled-only`), `whenToUse`, `doNotUse`, `alternatives`, `states`, `parts`, `properties`, `events`, `preview`, `presentation`, `presentations`, `deprecated`. |
| `packages/core/dist/custom-elements.json` | the same build | The custom-elements manifest editors read. |
| `packages/core/dist/browser/catalog.json` | the same build | Optional .NET adapter names, kept isolated from the neutral catalog. |
| `artifacts/widgets/` | `pnpm build:widgets` | One `ui://` document per entry plus its `resources/list` manifest. |
| `docs-site/dist/` | `pnpm docs:build` | Generated pages; see [`../../docs-site/README.md`](../../docs-site/README.md). |

## The additive compatibility rule

The catalog is additive-only while `CATALOG_ID` is unchanged. Adding an entry,
an optional prop, an event or a part is a minor bump.
`tools/guards/catalog-snapshot.json` records every entry, every prop's
optionality, every event key with the `browserName` it dispatches under, and
every part; `findBreakingChanges` compares the live catalog against it on every
gate run.

| Change | Verdict |
|---|---|
| New entry | Allowed |
| New optional prop, or one with a default | Allowed |
| New event, named slot, or part | Allowed |
| New `status`, `whenToUse`, `doNotUse`, `alternatives` | Allowed — metadata, not payload shape |
| Removed entry or removed prop | Breaking |
| Renamed prop | Breaking — read as a removal plus a new required prop |
| New required prop | Breaking — an existing payload stops validating |
| Optional prop becoming required | Breaking |
| Removed or renamed event | Breaking — an existing listener goes silent |
| Changed event `browserName` | Breaking — same reason, even if the semantic key is unchanged |
| Removed or renamed slot | Breaking — projected content stops rendering |
| Removed or renamed part | Breaking — an existing `::part()` selector stops matching |
| Reordered `parts` | Allowed — the snapshot sorts them |

Renaming or removing anything mints a new `CATALOG_ID`; that is the only
escape hatch, and changing the id is what makes the comparison permissive.
The snapshot is also asserted to be stamped with the current id, so a stale
snapshot cannot make the comparison inert.

## Related

- [Authoring a component](authoring.md) — the workflow that produces an entry.
- [Designed states](states.md) — the `states` field in detail.
- [Personalization](personalization.md) — the `personalization` field in detail.
- [`packages/core/src/manifest.ts`](../../packages/core/src/manifest.ts) — the types and the validator.
