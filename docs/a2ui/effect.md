# Scoped A2UI surfaces

Import `mountEffectSurface` from `@ahling_dev/agent-ui-a2ui/effect-surface`. Register the component modules used by the surface in the same catalog instance. Pass a mount element, surface ID and action callback. Actions default to denied. The host snapshots limits, accepted versions and allowed actions at mount.

Use `apply` for objects and `applyJson` for bounded JSON input. Check `accepted`, `renderable` and `errors`. Closing the scope removes the surface and interrupts running action callbacks. See the [Effect host guide](../effect/README.md).

## A2UI 1.0 surface rendering

Include `'1.0'` in `acceptedVersions` to render the final wire format. The host
accepts create, update components, update data and delete messages. It resolves
`@path` bindings, applies `@accessibility` and permits a component's `@catalogId`
when it names a registered catalog. Metadata extensions are inert. Event
actions still require an explicit host allowlist.

The Effect host handles rendering, event callbacks, and explicitly granted
function calls. Extension metadata stays inert. Keep `v0.9` and `v0.9.1` in the allowlist when the same host
serves older producers.

### Catalog routing

Pass `catalogs` as a registry of trusted component definitions keyed by
catalog ID. Pass `catalogId` to select the default when it differs from the
core catalog ID. A surface can select any registered catalog with its
`catalogId`, and final-wire nodes can override it with `@catalogId`. The
selected map supplies that node's props, renderer and personalization schema.
An unmapped catalog rejects the message without advancing the revision.

### Directional function calls

For final-wire sessions, pass `functionRpc.rendererFunctions` as a map keyed
first by catalog ID and then by function name. Each entry grants the agent
permission to invoke that particular Effect handler. Inbound
`callRendererFunction` frames use `apply` or `applyJson`. Forward the returned
`functionResponse` envelope to the agent through your own transport. An omitted
surface ID uses an empty data model. Explicit surface IDs must match the active
final-wire surface.

To call an agent function from a host-controlled interaction, register its
catalog and name in `functionRpc.agentFunctions`, supply `functionRpc.send`, and
run `surface.callAgent({ name, args })`. Deliver incoming
`agentFunctionResponse` frames to the same mount. Each call accepts one
correlated response. Duplicate, stale and unrelated responses are rejected.
Closing the mount interrupts handler work and pending requests. Calls have a
30-second default timeout. Use `timeoutMs` to set a different deadline.

Handlers own validation of their domain arguments. Register agent-callable
handlers only. A function requiring a browser user gesture belongs in an
explicit host UI action. RPC arguments support JSON Pointer bindings and nested function calls. All
static calls must pass their catalog grant checks before any handler runs.
Data read through a pointer is passed as JSON. Template interpolation and
executable component bindings remain unsupported.
