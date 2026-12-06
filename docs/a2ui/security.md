# Security

You are deciding whether to let model-authored JSON drive real components. This
page states the boundary the runtime enforces: what a payload can express, what
it can never reach, and which parts of the surface stay host-owned. The premise
is that a payload is untrusted input, not code, and the runtime is the only
thing that turns it into a render.

## What a payload can express

- A component name that is registered in a catalog the host allowlisted.
- Values for props that component declares, literal or bound to its own
  surface's data model.
- Child references by component ID, or a repeated template over a bound array.
- Accessibility metadata limited to `label`, `description`, `live`, `hidden`.
- One declared action per node, naming a host-registered action or function.
- Writes to its own surface's data model at a JSON Pointer.

## What it can never reach

| Attempt | Outcome |
|---|---|
| An unregistered component name | `INVALID_COMPONENT`; nothing renders. Under `onUnknownComponent: 'text-fallback'` the node becomes the catalog's own `HonestState` carrying bounded text, and the diagnostic still stands. |
| A prop the component does not declare | `INVALID_COMPONENT`, naming the prop. |
| A catalog ID the host did not register | `CATALOG_NOT_ALLOWED`. |
| A per-component catalog ID outside the allowed wire version or registry | `CATALOG_NOT_ALLOWED`. Cross-catalog routing requires final wire `1.0` and an explicitly registered catalog. |
| Children on a component whose manifest says it is a leaf | `INVALID_COMPONENT`. |
| An action name absent from the `actions` map | `ACTION_NOT_ALLOWED`. |
| A function name absent from the `functions` map | `ACTION_NOT_ALLOWED`. |
| An action field other than `event` or `functionCall` | `INVALID_COMPONENT`: "action contains unsupported executable fields". |
| A message aimed at a surface ID already used | `SURFACE_EXISTS`. |
| Any bound in [Runtime](runtime.md#limits) | The corresponding `*_LIMIT` code, with the update rolled back. |

There is no field in which a payload can name a function, a URL, a file, a
tool, or a .NET method. Named host handlers are the only executable capability
reachable from the wire, and both `actionPolicy` and `functionPolicy` let the
host refuse an individual call with a reason after the name check passes.

## What the payload never owns

**Personalization is host-owned.** A component's personalization fields are not
in its props schema, so a payload that writes one is rejected as an unknown
prop. Only the host's `personalizationResolver` supplies those values, and the
component's own schema validates the result. See
[Personalization](personalization.md).

**Raw tool payloads stay hidden.** `ToolCallCard` treats `showPayloads` as
personalization, defaulting to `false`. A payload can put arguments and results
into `input` and `output`, but it cannot open them: the card renders the
summary line until the person's own preference says otherwise.

**A degraded node is still a declared component.** `onUnknownComponent:
'text-fallback'` never widens what a payload can name. It substitutes one
catalog entry the host already registered, `HonestState`, with props the entry's
own schema parses; the unknown node's children, slots, action, accessibility and
`catalogId` are dropped rather than translated; and only its literal string
props survive, truncated and bound as text, so markup, CSS and `javascript:`
forms are inert characters. A catalog with no usable `HonestState` fails closed.
See [Runtime](runtime.md#unknown-components).

**The render context is derived, not authored.** Surface ID, component ID, base
path, theme, accessibility attributes and personalization all come from the
runtime, not from the message body.

## Structural defences

Before parsing, every payload is deep-cloned into frozen, plain JSON. That
clone is where several classes of attack die:

- `__proto__`, `prototype` and `constructor` are rejected as object keys and as
  JSON Pointer segments (`INVALID_JSON`, `INVALID_PATH`).
- Accessor properties are rejected before anything can invoke them, so a getter
  cannot run during validation.
- Cyclic structures, non-finite numbers, and non-plain objects are rejected.
- Catalogs, action maps and function maps are copied onto null-prototype
  objects and checked with own-property lookups, so an inherited property is
  never mistaken for a registered component or handler.
- Snapshots, envelopes and resolved values are deeply frozen, so a subscriber
  cannot mutate what another subscriber sees.
- Subscribers are isolated; one that throws cannot change routing or convert a
  committed operation into a failure.

Application is atomic. A rejected message leaves the previous surface state
exactly as it was, including the referential identity of the snapshot, so a
partially applied hostile update is not a state the host can observe.

## Isolation of the protocol itself

Wire vocabulary is confined to the adapter packages by a guard,
[`tools/guards/protocol-isolation.ts`](../../tools/guards/protocol-isolation.ts),
which fails the gate if a token such as `updateComponents`, `createSurface`,
`updateDataModel` or `catalogId` appears outside them. Components therefore
cannot grow protocol-specific behaviour, and a protocol revision cannot become
a library-wide migration. The guard also matches the superseded `v0.8` names
`surfaceUpdate` and `beginRendering`, because obsolete vocabulary is what a
model is most likely to reproduce.

## An extra layer for Effect

The Effect surface adds a preflight pass before the runtime sees a message at
all — no host functions, no cross-surface writes, no executable markup, no
unsafe URLs. See [Effect surface](effect.md).

## Related

- [Runtime](runtime.md)
- [Personalization](personalization.md)
- [Effect surface](effect.md)
- [`packages/a2ui/src/runtime.ts`](../../packages/a2ui/src/runtime.ts)
