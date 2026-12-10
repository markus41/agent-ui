# Reference

You know which page describes the behaviour and now want the exact signature.
This is every public export of `@ahling_dev/agent-ui-a2ui`, one line each. The
package is ESM-only. Its [Effect host](effect.md) is available at the `/effect-surface` subpath.

## Constants

| Export | Value | Meaning |
|---|---|---|
| `PACKAGE_NAME` | `'@ahling_dev/agent-ui-a2ui'` | The package's own name. |
| `DEFAULT_A2UI_PROTOCOL_VERSION` | `'v0.9'` | The production protocol line. |
| `SUPPORTED_A2UI_PROTOCOL_VERSIONS` | `['v0.9', 'v0.9.1', 'v1.0', '1.0']` | Every version the parser understands. |
| `A2UI_NAMED_CHILD_SLOTS` | `['primary', 'secondary', 'evidence', 'actions', 'free-text']` | Component keys treated as child slots, not props. |

## Catalog

| Export | Signature | Does |
|---|---|---|
| `toA2UICatalog` | `(entries) => A2UICatalog<TEntries>` | Maps catalog entries into a definition map keyed by component name. |
| `toA2UICatalogDefinition` | `(entry) => A2UIComponentDefinition<…>` | Maps one entry, preserving its typed props, events and personalization. |
| `A2UIComponentDefinition` | type | `props`, `acceptsChildren`, `personalization?`, `description`, `render`. |
| `A2UICatalog` | type | The definition map, with each entry's name preserved as a key. |
| `A2UIRenderContext` | type | `surfaceId`, `componentId`, `basePath`, `theme?`, `personalization?`, `accessibility`, `attributes`, `liveRegionMode`. |
| `A2UIRenderArgs` | type | The entry's render arguments plus the optional `context`. |

## Catalog validation

| Export | Signature | Does |
|---|---|---|
| `validateA2UICatalog` | `(catalog: unknown) => string[]` | Lists every problem in a catalog; empty means valid; never throws. |
| `a2uiCatalogSchema` | `z.ZodType<Record<string, A2UIComponentDefinition>>` | The same check as a schema. |
| `a2uiComponentDefinitionSchema` | `z.ZodType<A2UIComponentDefinition>` | One definition as a schema. |
| `samplePayload` | `(schema, path?) => Record<string, unknown>` | Builds one real value per prop, proving a schema is satisfiable. |

## Protocol

| Export | Signature | Does |
|---|---|---|
| `parseA2UIMessage` | `(input: unknown, acceptedVersions?) => A2UIProtocolParseResult` | Validates a wire message and normalizes it into an operation. |
| `createA2UIActionEnvelope` | `(input) => A2UIActionEnvelope` | Builds the action envelope a host returns to the agent. |
| `createA2UIActionTransportMetadata` | `(input) => A2UIActionTransportMetadata` | Builds the separate `a2uiRendererDataModel` transport shape. |
| `createA2UIFunctionResponseEnvelope` | `(input) => A2UIFunctionResponseEnvelope` | Builds a `v1.0` function response. |
| `a2uiAgentMessageSchema` | Zod union | The full accepted wire union. |
| `A2UIAgentMessage` | type | The inferred wire message. |
| `A2UIProtocolVersion` | type | `'v0.9' \| 'v0.9.1' \| 'v1.0'`. |
| `A2UIRuntimeOperation` | type | A `create`, `nodes`, `data`, `delete`, `call` or `action-response` operation. |
| `A2UIRuntimeNodeInput` | type | One normalized component: `id`, `type`, `catalog?`, `accessibility?`, `child?`, `children?`, `slots`, `action?`, `props`. |
| `A2UIProtocolParseResult` | type | `{ success: true, operation }` or `{ success: false, problems }`. |
| `A2UIProtocolProblem` | type | `{ path, message }`, the path being a JSON Pointer. |
| `A2UIActionEnvelope` | type | `version` plus `action` with name, surface, source component, timestamp, context. |
| `A2UIActionTransportMetadata` | type | The data model carried beside an action, per surface. |
| `A2UIFunctionResponseEnvelope` | type | `version: 'v1.0'` plus `functionResponse`. |

## Runtime

| Export | Signature | Does |
|---|---|---|
| `createA2UIRuntime` | `(options: A2UIRuntimeOptions) => A2UIRuntime` | Constructs a runtime; the supported entry point. |
| `A2UILiveRegionOwnership` | type | `'component' \| 'host'`; host-only ownership for composed announcements. |
| `A2UIRuntime` | class | The retained surface store; see the methods below. |

### Methods

| Method | Signature | Does |
|---|---|---|
| `apply` | `(input: unknown) => A2UIApplyResult` | Applies one message atomically and notifies subscribers. |
| `applyAll` | `(inputs: readonly unknown[]) => readonly A2UIApplyResult[]` | Applies a batch with a single notification. |
| `getSnapshot` | `() => A2UIRuntimeSnapshot` | The current revision and every surface, memoized. |
| `getErrors` | `() => readonly A2UIRuntimeError[]` | The errors from the most recent apply. |
| `subscribe` | `(listener) => () => void` | Observes committed snapshots; returns an unsubscribe. |
| `subscribeErrors` | `(listener) => () => void` | Observes recorded errors. |
| `subscribeActions` | `(listener) => () => void` | Observes action envelopes and their transport metadata. |
| `subscribeFunctionResponses` | `(listener) => () => void` | Observes `v1.0` function responses. |
| `resolveSurface` | `(surfaceId) => A2UIResolvedNode \| undefined` | The resolved tree from `root`, without rendering. |
| `renderSurface` | `(surfaceId) => unknown` | The renderer output for the surface. |
| `dispatchNodeAction` | `(surfaceId, componentId, eventDetail?) => Promise<A2UIActionRouteResult>` | Routes a node's declared action through policy and handler. |

### Options

| Option | Type | Notes |
|---|---|---|
| `catalog` | `A2UIComponentCatalog` | One catalog; mutually exclusive with `catalogs`. |
| `catalogs` | `A2UICatalogRegistry` | Several catalogs keyed by catalog ID. |
| `catalogId` | `string` | The default surface catalog; defaults to the core `CATALOG_ID`. |
| `acceptedCatalogIds` | `readonly string[]` | Extra IDs accepted only for allowlisted host functions. |
| `acceptedVersions` | `readonly A2UIProtocolVersion[]` | Defaults to `['v0.9', 'v0.9.1']`. |
| `actions` | `Record<string, A2UIActionHandler>` | The complete set of reachable host actions. |
| `actionPolicy` | `A2UIActionPolicy` | Per-envelope allow decision, with an optional reason. |
| `functions` | `Record<string, A2UIFunctionHandler>` | Synchronous host functions callable from values and actions. |
| `functionPolicy` | `A2UIFunctionPolicy` | Per-invocation allow decision. |
| `personalizationResolver` | `A2UIPersonalizationResolver` | Host-owned preferences; see [Personalization](personalization.md). |
| `now`, `nextActionId` | `() => Date`, `() => string` | Injectable clock and action-ID source. |
| `max*`, `pendingActionTtlMs` | `number` | The bounds tabled in [Runtime](runtime.md#limits). |

### Result and state types

| Type | Shape |
|---|---|
| `A2UIApplyResult` | `{ ok: true, snapshot }` or `{ ok: false, snapshot, errors }`. |
| `A2UIRuntimeSnapshot` | `{ revision, surfaces }`. |
| `A2UISurfaceSnapshot` | `{ id, version, catalog, sendData, theme?, data, nodes, errors }`. |
| `A2UIRuntimeNodeSnapshot` | `{ id, type, props, accessibility?, child?, children?, slots, action? }`. |
| `A2UIResolvedNode` | `{ id, type, basePath, props, accessibility?, children }`. |
| `A2UIRuntimeError` | `{ code, message, path, surfaceId?, componentId? }`. |
| `A2UIRuntimeErrorCode` | The 20 codes tabled in [Runtime](runtime.md#errors). |
| `A2UIRuntimeAction` | `{ kind: 'event', name, context, wantResponse, responsePath? }` or `{ kind: 'function', call }`. |
| `A2UIRuntimeFunctionCall` | `{ name, args, catalog?, returnType? }`. |
| `A2UIFunctionReturnType` | `'string' \| 'number' \| 'boolean' \| 'array' \| 'object' \| 'any' \| 'void'`. |
| `A2UIActionRouteResult` | An `event` result with its envelope, a `function` result with its output, or an error. |
| `A2UIFunctionInvocation` | `{ name, args, catalog, origin, surfaceId?, componentId?, returnType? }`. |
| `A2UIPersonalizationRequest` | `{ surfaceId, componentId, componentType, catalogId, basePath }`. |
| `A2UIPersonalizationResolver` | `(request) => Record<string, unknown> \| undefined`. |
| `A2UIActionHandler`, `A2UIFunctionHandler` | Handler signatures; function handlers must be synchronous. |
| `A2UIActionPolicy`, `A2UIFunctionPolicy` | `=> boolean \| { allowed, reason? }`. |
| `A2UIComponentCatalog`, `A2UICatalogRegistry` | A definition map, and a map of those keyed by catalog ID. |

## Related

- [Runtime](runtime.md)
- [Messages](messages.md)
- [Catalog mapping](catalog-mapping.md)
- [`packages/a2ui/src/index.ts`](../../packages/a2ui/src/index.ts)
