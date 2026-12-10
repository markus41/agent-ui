# Event boundary

For anyone who needs to know exactly what this package will accept off the
wire, and what it does to a frame before a reducer ever sees it. Everything
here lives in [`protocol.ts`](../../packages/ag-ui/src/protocol.ts), which is
the only file in the package permitted to import the official software
development kit (SDK).

## The pinned SDK

| Fact | Value |
|---|---|
| Dependency | `@ag-ui/core`, exact-pinned at `1.0.5` |
| Re-stated in code as | `OFFICIAL_AG_UI_CORE_VERSION` |
| Event vocabulary | `AG_UI_EVENT_TYPES`, the SDK's `EventType` values |
| Isolation proof | [`protocol-boundary.test.ts`](../../packages/ag-ui/src/protocol-boundary.test.ts) |

The isolation test reads every non-test source file in the package and asserts
that exactly one of them — `protocol.ts` — contains an `@ag-ui/` import. A
repository-wide guard,
[`tools/guards/protocol-isolation.ts`](../../tools/guards/protocol-isolation.ts),
separately forbids AG-UI vocabulary such as `RUN_STARTED` or `TOOL_CALL_START`
in any package source outside the four adapter directories. Pinning plus
isolation is what lets an SDK upgrade stay a one-file change.

## Accepted event families

All thirty-three `EventType` members are modelled by the framework-owned
`AgUiEvent` union, so the boundary accepts the complete pinned vocabulary.

| Family | Events |
|---|---|
| Run lifecycle | `RUN_STARTED`, `RUN_FINISHED`, `RUN_ERROR` |
| Steps | `STEP_STARTED`, `STEP_FINISHED` |
| Text | `TEXT_MESSAGE_START`, `TEXT_MESSAGE_CONTENT`, `TEXT_MESSAGE_END`, `TEXT_MESSAGE_CHUNK` |
| Tool calls | `TOOL_CALL_START`, `TOOL_CALL_ARGS`, `TOOL_CALL_END`, `TOOL_CALL_CHUNK`, `TOOL_CALL_RESULT` |
| State | `STATE_SNAPSHOT`, `STATE_DELTA`, `MESSAGES_SNAPSHOT` |
| Activity | `ACTIVITY_SNAPSHOT`, `ACTIVITY_DELTA` |
| Reasoning | `REASONING_START`, `REASONING_MESSAGE_START`, `REASONING_MESSAGE_CONTENT`, `REASONING_MESSAGE_END`, `REASONING_MESSAGE_CHUNK`, `REASONING_END`, `REASONING_ENCRYPTED_VALUE` |
| Deprecated thinking | `THINKING_START`, `THINKING_TEXT_MESSAGE_START`, `THINKING_TEXT_MESSAGE_CONTENT`, `THINKING_TEXT_MESSAGE_END`, `THINKING_END` |
| Sideband | `RAW`, `CUSTOM` |

## Parsing

Four entry points cover the two input shapes and the two error styles.

```ts
import { safeParseAgUiEvent, safeParseAgUiEventJson } from '@ahling_dev/agent-ui-ag-ui';

const parsed = safeParseAgUiEventJson(frame);
if (!parsed.success) reportIssues(parsed.issues);
```

`safeParseAgUiEvent` and `safeParseAgUiEventJson` return an `AgUiParseResult`
discriminated on `success`. `parseAgUiEvent` and `parseAgUiEventJson` throw
`AgUiProtocolValidationError` instead, carrying the same `issues` array — a
framework-owned error, never an SDK or Zod error. The safe forms are wrapped so
that hostile input, including throwing getters and proxies, produces an issue
rather than an exception.

## Normalization

A frame that passes schema validation is normalized exactly once before it is
returned, so downstream code never re-walks protocol data.

- Every arbitrary payload is deep-cloned into owned JSON: `STATE_SNAPSHOT`
  snapshots, `ACTIVITY_SNAPSHOT` content, `MESSAGES_SNAPSHOT` messages,
  `CUSTOM` values, `RAW` events, `RUN_STARTED` input state, tool parameters,
  forwarded properties and resume payloads, `RUN_FINISHED` results and
  interrupt schemas or metadata, and any `rawEvent`.
- Cloning is done by `cloneJsonValue`, which rejects non-finite numbers, cyclic
  references, and objects whose prototype is neither `Object.prototype` nor
  `null`. It throws `JsonValueError` with the failing path.
- `STATE_DELTA.delta` and `ACTIVITY_DELTA.patch` are re-validated against
  `JsonPatchOperationSchema`. The SDK types these as an untyped array; the
  boundary strengthens them to RFC 6902 operations.
- SDK defaults survive as-is: a `TEXT_MESSAGE_START` without a role parses as
  `assistant`, an `ACTIVITY_SNAPSHOT` without `replace` parses as `true`, and a
  cross-language `parentMessageId: null` normalizes to `undefined`.

## Limits

`AG_UI_LIMITS` is exported so a host can report the same numbers the boundary
enforces. Exceeding one produces a validation failure, not a truncated value.

| Limit | Value |
|---|---|
| `maxJsonFrameCharacters` | 1,000,000 |
| `maxJsonDepth` | 64 |
| `maxJsonNodes` | 100,000 |
| `maxJsonStringCharacters` | 1,000,000 |
| `maxCollectionItems` | 1,000 |
| `maxEventBatchSize` | 10,000 |
| `maxMessages` | 1,000 |
| `maxPatchOperations` | 1,000 |
| `maxDeltaCharacters` | 262,144 |
| `maxRetainedTextCharacters` | 1,000,000 |
| `maxValidationIssues` | 256 |

`boundAgUiValidationIssues` keeps only the most recent `maxValidationIssues`
entries, so a hostile stream cannot grow a snapshot without bound.

## What is rejected

A frame is rejected — never partially applied — when it is malformed JSON,
carries an unknown `type`, fails its event schema, contains a non-finite
number or a cycle, exceeds any limit above, or carries a patch array that is
not valid RFC 6902. Each failure becomes one or more `AgUiValidationIssue`
records with a `code` of `invalid-json`, `invalid-event`, `invalid-sequence`,
or `invalid-patch`, a message, a path, and the event type when it is known.
Sequence problems are the reducer's; see [Reducer](reducer.md).

## Deprecated `THINKING_` events

The pinned SDK still defines the five `THINKING_` events and marks them
deprecated in favour of `REASONING_`, with removal scheduled for its `1.0.0`.
This package accepts both, and a shim in
[`thinking-shim.ts`](../../packages/ag-ui/src/thinking-shim.ts) rewrites each
deprecated frame onto its reasoning equivalent before the reducer sees it, so
there is one reasoning path to fix rather than two until the pin lands.

| Deprecated frame | Reduced as |
|---|---|
| `THINKING_START` | `REASONING_START` on `legacy-thinking-phase` |
| `THINKING_TEXT_MESSAGE_START` | `REASONING_MESSAGE_START` on `legacy-thinking:<runId>` |
| `THINKING_TEXT_MESSAGE_CONTENT` | `REASONING_MESSAGE_CONTENT` on the open stream |
| `THINKING_TEXT_MESSAGE_END` | `REASONING_MESSAGE_END` on the open stream |
| `THINKING_END` | `REASONING_END` on `legacy-thinking-phase` |

The identifiers are synthesized because the deprecated events carry none of
their own; the run identifier falls back to `legacy-thinking:unknown` when the
run is unknown, and `THINKING_START.title` has no reasoning counterpart and is
dropped. The rewrite is state-dependent — it reads the run identifier and the
open-stream cursor — so it lives in front of the reducer rather than in the
stateless normalization above.

Three consequences are worth knowing. The snapshot counts rewritten frames in
`shimmedThinkingEventCount`, which is how a host reports that an agent still
speaks the vocabulary the SDK is about to remove. A sequence issue raised after
the rewrite names the reasoning event the frame was folded onto, not the
deprecated one. And a completed reasoning entry now carries no `streamMode` at
all, whichever vocabulary produced it: the separate thinking path used to leave
`streamMode: 'explicit'` on an entry it had already marked `complete`, which
disagreed with every other end handler in the reducer. `streamMode` describes a
stream in progress, so it is cleared on completion; a host that read it after
`status` reached `complete` sees `undefined` where a legacy thinking stream
previously gave `'explicit'`.

Apart from that one field, a host renders reasoning identically whichever
vocabulary an agent emits, and gains nothing by migrating its own rendering
code when the SDK drops the old names. `fixtures/ag-ui/thinking-stream.json` and its twin
`reasoning-stream.json` hold both vocabularies for the same run and are
replayed against each other.

## Related

- [Reducer](reducer.md) — what happens to an accepted event.
- [JSON Patch](json-patch.md) — the delta subset validated here and applied there.
- [Reference](reference.md) — signatures for every parsing export.
- [`SUPPORT.md`](../../SUPPORT.md) — the repository-wide protocol matrix.

## AG-UI 1.0 streams

A cancelled `RUN_FINISHED` produces a terminal `cancelled` snapshot and retains
the text and tool results already received. For a structured tool result,
`result` remains the text projection and `resultParts` keeps the original
part order for a host to render. Resolve file references through the host.

`SUBAGENT_STARTED`, `SUBAGENT_FINISHED` and `SUBAGENT_ERROR` record subagent
status in the snapshot. Explicit text and tool starts preserve subagent
attribution. Concurrent implicit chunk cursors still use the existing
single-stream model. Legacy thinking events remain accepted.
