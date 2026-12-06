# Data binding: from `structuredContent` to properties

A built document carries one catalog element in the shell's default slot,
for example `<aui-stat-tile>` inside `<aui-surface-shell>`. The host sends
data, not markup, so something has to be the seam between a tool result and a
component — and it has to be data-driven, because no component is wired by
hand.

## What happens on a result

`bindToolResult(shell, payload)` in
`components/surface-shell/embedded/bind-structured-content.ts`:

1. **Finds the slotted element.** The first element child of the shell. The
   generic `surface.html` has none, and a host that drives the shell itself is
   a supported shape, so an absent child is normal and nothing is bound.
2. **Reads `structuredContent`.** Only plain objects bind to element properties.
   Arrays, scalars and null remain available in the `aui-tool-result` event.
3. **Lists the element's declared public properties.** The constructor's Lit
   `elementProperties` map, excluding `state: true` entries. This is the same
   map the catalog build reads to emit `catalog.json`, so a widget binds
   exactly the documented properties of the component it carries, and a
   renamed property cannot keep binding its old name.
4. **Assigns each matching key** and returns the names it assigned. Keys with
   no declared property are ignored.

Binding runs before `aui-tool-result` is dispatched, so a listener observes
already-bound properties.

## What is not bound

The `content` array — text, images, resources — is the model-facing half of
the result. It is not assigned to the component; it stays on the event's
`detail.result` for a listener that wants it.

## Shaping a tool result

Match the keys to the component's declared properties, which its docs page and
`packages/core/dist/catalog.json` list. For `aui-stat-tile`:

```json
{ "label": "Open incidents", "value": 12, "state": "ready" }
```

A key the component does not declare is dropped silently; a value of the
wrong type is assigned as-is, exactly as it would be from a controlled page.

## Why the allowlist

An arbitrary key from a remote payload landing on an element is how a payload
starts writing `innerHTML`, `onclick`, or a prototype member. Deriving the
allowlist from the component's own metadata, rather than from a table shipped
alongside it, means the allowlist cannot drift from the component.

## Related

- [Surface shell](surface-shell.md) — the state the result sets.
- [Quick start](quick-start.md) — a tool that returns bindable content.
