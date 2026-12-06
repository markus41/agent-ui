# Messages

You are producing A2UI messages for this runtime, or debugging one it rejected.
This page lists the wire messages the package accepts, how the supported
protocol versions differ, and what parsing turns them into. The whole wire
vocabulary is confined to
[`protocol.ts`](../../packages/a2ui/src/protocol.ts); everything downstream
consumes framework-owned operations instead.

## The envelope

Every message is a strict JSON object carrying `version` plus exactly one
operation key. Unknown keys, a missing `version`, and an unsupported version
are rejected. Both `parseA2UIMessage` and the runtime accept `v0.9` and
`v0.9.1` by default. Pass `acceptedVersions: ['1.0']` to the runtime for the
[current upstream wire format](https://a2ui.org/specification/v1.0-a2ui/).
Use `v1.0` only for producers that emit the earlier candidate dialect.

The following final-wire message creates a surface with a bound button label.
Import the kit's Button module and register its catalog in the runtime before
applying the message.

```json
{
  "version": "1.0",
  "createSurface": {
    "surfaceId": "review",
    "catalogId": "aui://agent-ui/v1",
    "dataModel": { "label": "Open release notes" },
    "components": [
      { "id": "root", "component": "Button", "label": { "@path": "/label" }, "state": "ready" }
    ]
  }
}
```

## Operations in the v0.9 and candidate dialects

| Message | Versions | Fields |
|---|---|---|
| `createSurface` | `v0.9`, `v0.9.1` | `surfaceId`, `catalogId` (required), `theme?`, `sendDataModel?` |
| `createSurface` | `v1.0` | `surfaceId`, `catalogId?`, `sendDataModel?`, `components?`, `dataModel?` |
| `updateComponents` | all | `surfaceId`, `components` (at least one) |
| `updateDataModel` | all | `surfaceId`, `path?`, `value?` |
| `deleteSurface` | all | `surfaceId` |
| `callFunction` | `v1.0` | `functionCallId`, `wantResponse?`, `callFunction: { call, catalogId?, args? }` |
| `actionResponse` | `v1.0` | `actionId`, `actionResponse: { value }` or `{ error: { code, message } }` |

Identifiers (`surfaceId`, `functionCallId`, `actionId`) are 1–256 characters
with no control characters. A `component` type name is 1–128 characters
matching a JavaScript-style identifier, and `Surface` is reserved. `catalogId`
is 1–2048 characters. `path` is at most 4096 characters.

## Version differences

| Behaviour | `v0.9` / `v0.9.1` | `v1.0` |
|---|---|---|
| `createSurface` requires `catalogId` | yes | no |
| `theme` on `createSurface` | accepted | rejected |
| Components and data in the create message | not accepted | `components`, `dataModel` |
| Deleting a data-model value | omit `value` | send `value: null` |
| `updateDataModel` may omit `value` | yes, meaning delete | no, `value` is required |
| Per-component `catalogId` | rejected | accepted, must match the surface catalog |
| `returnType` inside a function-call value | accepted | rejected |
| `catalogId` inside a function-call value | rejected | accepted |
| `wantResponse` / `responsePath` on an event action | rejected | accepted |
| `callFunction`, `actionResponse` | rejected | accepted |

`v0.9.1` is a patch alias of the `v0.9` line and behaves identically here.

## Component objects in the v0.9 and candidate dialects

Inside `updateComponents` (and `v1.0` `createSurface`), each entry carries
`id` and `component`, optionally `catalogId` and `accessibility`, and any
other JSON keys. Parsing sorts those remaining keys:

- `child`, `children` and `action` are structural, never props.
- The named child slots — `primary`, `secondary`, `evidence`, `actions`,
  `free-text`, exported as `A2UI_NAMED_CHILD_SLOTS` — become slots, unless the
  target component declares a prop of that name, in which case they stay props.
- Everything else is a prop, validated against the component's schema.

Every value must be JSON. `accessibility` accepts only `label`, `description`,
`live` (`off`, `polite`, `assertive`) and `hidden`.

## What parsing produces

`parseA2UIMessage(input, acceptedVersions?)` returns either
`{ success: true, operation }` or `{ success: false, problems }`, and never
throws. Each problem is `{ path, message }` where `path` is a JSON Pointer into
the rejected message. The operations are:

| `operation.kind` | From | Carries |
|---|---|---|
| `create` | `createSurface` | `surfaceId`, `catalog?`, `sendData`, `theme?`, `nodes`, `data` |
| `nodes` | `updateComponents` | `surfaceId`, `nodes` |
| `data` | `updateDataModel` | `surfaceId`, `path` (defaults to `/`), `delete`, `value?` |
| `delete` | `deleteSurface` | `surfaceId` |
| `call` | `callFunction` | `functionCallId`, `wantResponse`, `call` |
| `action-response` | `actionResponse` | `actionId`, `value?`, `error?` |

Every operation carries the `version` it came from, so the runtime can keep
version-specific behaviour without re-reading the wire shape.

## Sending back

Three helpers build the envelopes a host returns to the agent, so transport
code never hand-writes protocol JSON: `createA2UIActionEnvelope`,
`createA2UIActionTransportMetadata` (the separate
`a2uiRendererDataModel` shape, emitted only when the surface asked for
`sendDataModel`), and `createA2UIFunctionResponseEnvelope` (`v1.0`).

## Related

- [Runtime](runtime.md)
- [Security](security.md)
- [Reference](reference.md)
- [`packages/a2ui/src/protocol.ts`](../../packages/a2ui/src/protocol.ts)
