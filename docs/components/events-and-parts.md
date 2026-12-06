# Events and parts

For anyone wiring a component into an application: how a component reports
what a person did, and how a host restyles the inside of a shadow tree. Both
are public contracts, declared on the catalog entry and carried into
`catalog.json` and `custom-elements.json`, so removing or renaming either
breaks consumers exactly as removing a prop does.

## Custom events

An entry's `events` map is keyed by a stable semantic name — the name generated
consumer bindings use — and each value declares the browser event name, a
description, and a Zod schema for the detail.

```ts
events: {
  Sort: {
    browserName: 'aui-sort',
    description: 'Report the column and direction selected for local sorting.',
    detail: z.object({
      key: z.string().describe('The column key selected for sorting.'),
      direction: z.enum(['ascending', 'descending']).describe('The resulting sort direction.'),
    }),
  },
}
```

Rules `defineComponent` enforces:

- `browserName` matches `aui-<kebab>` — the same shape as a tag name.
- Both the event and every field of its detail carry a non-empty description.
- `browserName` is unique across the whole catalog; the build throws on a
  duplicate.

Components dispatch with `bubbles: true` and `composed: true`, so the event
crosses the shadow boundary and a listener on an ancestor sees it.

```ts
document.querySelector('aui-data-grid')
  .addEventListener('aui-sort', (event) => {
    const { key, direction } = event.detail;
    reorder(key, direction);
  });
```

`custom-elements.json` types each one as `CustomEvent<{ … }>` built from the
detail schema, so an editor completes `event.detail` correctly.

An entry with no events declares `events: {}`. That is a legitimate answer for
a display-only component — `StatTile` declares it.

### An event reports; it does not decide

For a surface a person must agree to, the distinction is load-bearing rather
than stylistic. `aui-approval-card` declares four events and still owns no
consent decision: each one reports a fact the host had already set — that a
checkpoint is queued, that a reversible action was applied, that a projected
draft changed, that control went back to the host. The decision itself stays a
host-controlled prop the element never mutates and never emits, which is what
keeps the entry off the consent allowlist. Worked out in full, including the
language-neutral detail shapes a non-JavaScript backend consumes, in
[the consent boundary](consent-boundary.md).

## CSS Shadow Parts

`::part()` is the only styling hook that crosses a shadow boundary. A component
that declares no parts can be consumed but never adapted, and a consumer who
cannot adapt a component rebuilds it instead — which is the non-adoption this
catalog keeps paying for. `parts` names the few regions worth adapting, not
every element in the tree.

```css
.aui-ui-root aui-stat-tile::part(value) {
  font-variant-numeric: tabular-nums;
}

.aui-ui-root aui-data-grid::part(head) {
  text-transform: none;
}
```

The parts guard holds every entry to four things: at least a `root` and a
`state` part, no duplicates, kebab-case names only, and — asserted by mounting
the component — every declared part is actually emitted and every emitted part
is declared. It also checks that `catalog.json` carries the parts, since
otherwise every non-JavaScript consumer is blind to them.

Names are per component. `aui-stat-tile` exposes `root`, `label`, `value`,
`delta`, `spark`, `state`; `aui-data-grid` exposes `root`, `head`, `badge`,
`state`; `aui-toggle` exposes `root`, `switch`, `track`, `thumb`, `label`,
`description`, `state`. Read the entry, `catalog.json`, or the generated
documentation site rather than guessing.

Menu exposes `panel` for the positioned `role="menu"`, `item` for each action,
and `label` for the visible action text. A compact host may allow a confirmation
label to wrap without querying the shadow root:

```css
.compact-actions aui-menu::part(label) {
  overflow: visible;
  text-overflow: clip;
  white-space: normal;
}
```

Set Menu's `panelId` when a trigger uses `aria-controls`, and `labelledBy` when
that trigger or an external heading names the panel. Those properties apply to
the actual internal `role="menu"`; when `labelledBy` is present it replaces the
fallback `aria-label`.

## Slots

`acceptsChildren` says whether declarative children may be projected into the
default slot. When it is true, the custom-elements manifest emits the default
slot for the element. `aui-surface-shell` accepts children; most primitives
do not.

## Related

- [The catalog](catalog.md) — where `events`, `parts` and `acceptsChildren` are declared.
- [Using components](using-components.md) — importing an element and setting its properties.
- [Design tokens](../tokens/README.md) — the other half of restyling, from outside the shadow root.
- [`packages/core/src/manifest.ts`](../../packages/core/src/manifest.ts)
