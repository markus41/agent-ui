# State store

For the host developer holding run state between the transport and the view.
It answers: how do frames get into the store, when do subscribers hear about
it, and how does a surface turn a snapshot into rendered components? The code
is [`store.ts`](../../packages/ag-ui/src/store.ts).

## Creating a store

```ts
import { createAgentRunStore } from '@ahling_dev/agent-ui-ag-ui';

const store = createAgentRunStore({
  onListenerError: (error) => reportDiagnostic(error),
});
```

`AgentRunStoreOptions` takes an `initialSnapshot` to resume from, and an
`onListenerError` hook. The hook exists because a throwing subscriber must not
corrupt protocol state: a listener failure is caught, reported, and the
remaining subscribers still receive the snapshot. A throwing hook is swallowed
in turn.

## The store surface

| Member | Behaviour |
|---|---|
| `getSnapshot()` | The current `AgentRunViewModel`. Pull whenever needed; it never changes in place. |
| `subscribe(listener)` | Registers a listener, returns its unsubscribe function. |
| `dispatch(event)` | Validates and reduces one unknown input, then notifies. |
| `dispatchJson(json)` | The same for one JSON frame; oversized frames are rejected unparsed. |
| `dispatchMany(events)` | Reduces an iterable, then notifies **once**. |
| `dispatchJsonMany(frames)` | Optional; the built-in store implements it for JSON batches. |
| `failTransport(message, code?)` | Ends a snapshot that has not reached an outcome as a transport error. |
| `reset(next?)` | Replaces the snapshot, defaulting to a fresh empty one. |

Every mutating call returns the committed snapshot, so a caller does not need a
subscription to read the result of its own dispatch.

## Notification semantics

One dispatch call produces one notification, whatever it contained. A batch of
a thousand deltas therefore costs one render, not a thousand. Notifications are
queued rather than nested: if a listener dispatches during notification, the
new snapshot is appended and delivered after the current pass, so subscribers
always see committed snapshots in commit order. Each queued notification
carries the listener set captured when it was queued.

`subscribe` plus `getSnapshot` is the shape an external-store adapter expects,
which is why the store needs no framework runtime of its own.

## Selectors

Rendering usually depends on part of a snapshot. `subscribeAgentRunSelector`
notifies only when the selected value changes, using `Object.is` by default.

```ts
import { subscribeAgentRunSelector } from '@ahling_dev/agent-ui-ag-ui';

const stop = subscribeAgentRunSelector(
  store,
  (snapshot) => snapshot.status,
  (status) => setBusy(status === 'running'),
);
```

Pass a fourth argument to compare with something other than reference equality.

## Controlled mode with STATE_SNAPSHOT and STATE_DELTA

In controlled mode the agent owns shared run state and the surface renders it.
A human-in-the-loop approval therefore needs no side channel: the host writes
the decision into run state, the reducer folds it, and a selector turns it back
into a phase a card can render. The selectors are in
[`selectors.ts`](../../packages/ag-ui/src/selectors.ts) and are pure functions
of one snapshot.

The convention is one record keyed by tool-call identifier, under
`APPROVAL_STATE_KEY`:

```json
{ "revision": 2, "approvals": { "call-1": { "status": "pending" } } }
```

```mermaid
sequenceDiagram
    participant Agent as Agent host
    participant Store as AgentRunStore
    participant Selector as selectApprovalPhase
    participant Card as aui-approval-card
    Agent->>Store: STATE_SNAPSHOT with approvals call-1 pending
    Store->>Selector: committed snapshot
    Selector->>Card: pending
    Card->>Agent: operator decision, host owned
    Agent->>Store: STATE_DELTA replacing status with approved
    Store->>Selector: committed snapshot
    Selector->>Card: approved
```

| Selector | Answers |
|---|---|
| `selectRunState(snapshot)` | The shared state as last committed. |
| `selectToolCall(snapshot, id)` | One `AgentToolCallView`, or `undefined`. |
| `selectApprovalPhase(snapshot, id)` | `pending`, `approved`, `rejected`, or `none`. |
| `selectPendingApprovals(snapshot)` | Every call still waiting, host-written order first. |
| `selectReasoning(snapshot)` | The visible reasoning summaries. |

`selectApprovalPhase` reads `state.approvals[toolCallId]` first, so a host that
writes the decision owns it outright. A marker may be the status string, a
boolean, or a record carrying `status`, `decision`, `phase`, `state`, or
`approved`; alongside the three canonical phases it accepts the spellings the
catalog already uses — `awaiting-approval` reads as pending, `denied` and
`declined` as rejected. When shared state says nothing, a `TOOL_CALL_RESULT`
whose content parses as JSON and carries the same marker — at its root or under
`approval` — is read instead; prose never parses, so it is never mistaken for a
decision. A call with no marker anywhere is `none`, meaning no approval flow,
not a pending one.

Mapping the phase onto the catalog is the host's, one line each:
`pending` renders `tool-call-card` at `awaiting-approval` and `approval-card`
at `pending`; `rejected` renders `declined` and `denied`. Golden streams for
both directions live in [`fixtures/ag-ui/`](../../fixtures/ag-ui) and are
replayed by `golden-fixtures.test.ts`; `pnpm snapshot:ag-ui` regenerates their
expected snapshots so a reducer change shows up as a reviewed diff.

`selectPendingApprovals` returns a fresh array per call, so subscribe to it
with an equality function rather than the default `Object.is`.

## Consuming a transport

`consumeAgUiEvents(source, store, options)` pulls an `AsyncIterable` and
dispatches into the store, buffering to keep notification volume bounded.

| Option | Default | Meaning |
|---|---|---|
| `signal` | none | An `AbortSignal` that stops consumption. |
| `jsonStrings` | `false` | Treat string frames as JSON and parse at the boundary. |
| `flushIntervalMs` | `16` | Longest delay before a partial batch is committed. |
| `maxBatchSize` | `256` | Buffered events before a forced flush; clamped to 1–1,000. |

A batch is committed when it reaches `maxBatchSize`, when the flush timer
fires, or immediately on a `RUN_FINISHED` or `RUN_ERROR` frame, so a terminal
state is never left waiting on a timer. Non-finite or non-positive option
values fall back to the defaults, and an untrusted `maxBatchSize` cannot raise
the hard cap.

Three endings all produce a terminal snapshot instead of an exception. An abort
records `AG_UI_TRANSPORT_ABORTED`; a transport that ends while the run is still
`running` records `AG_UI_TRANSPORT_TRUNCATED`; a transport that throws records
its own message under the default `AG_UI_TRANSPORT_ERROR`. In every case
buffered events are flushed first, and the iterator is closed cooperatively
with a bounded wait so a stuck transport cannot block the caller.

**A failure before `RUN_STARTED` counts.** A source that throws or is aborted
before the run begins ends the snapshot at `error` with the reason under
`transportError`, so a backend that is down is distinguishable from one that
connected and sent nothing — the latter still returns an `idle` snapshot. A
run that already reached `completed`, `interrupted` or `error` is left alone;
see [the reducer's transport-failure contract](reducer.md#transport-failure).

## Rendering a surface

A surface reads snapshot fields and maps them to component properties. The
mapping is host-owned, which is what keeps protocol vocabulary out of the
component catalog. The cross-protocol scenario in
[`tools/protocol-acceptance/cross-protocol-scenario.ts`](../../tools/protocol-acceptance/cross-protocol-scenario.ts)
shows the pattern: it takes an `AgentToolCallView`, maps `streaming`,
`waiting`, `completed`, and `error` onto the tool-call card's `running`,
`awaiting-approval`, `succeeded`, and `failed` phases, and reads its summary
out of `snapshot.state`. The visual gate then renders that lane beside a
directly configured card and a declarative one, and asserts they agree.

## Related

- [Quick start](quick-start.md) — the smallest working host.
- [Reducer](reducer.md) — what the snapshots contain.
- [Components](../components/README.md) — the catalog a surface renders with.
- [Reference](reference.md) — store and consumer signatures.

## Reconnect an Effect run

Open `openEffectRunSession(store, { threadId, runId })` from
`@ahling_dev/agent-ui-ag-ui/effect-stream` in a host-owned Effect scope. Give the
session exclusive write access to the store while it owns the run. Each
`session.connect({ response, threadId, runId, replay })` accepts an HTTP
response that the host has opened and authenticated for that identity.

- Use `replay: { kind: 'full' }` for the initial connection and for a server
  that can replay the stream from `RUN_STARTED`. A reconnect compares the
  already accepted SSE data and IDs before applying new events. A short or
  divergent replay leaves the last visible snapshot intact.
- For suffix replay, read `session.lastEventId()` before opening the request
  and pass that same value as `replay: { kind: 'suffix', after }`. The host
  can send it as `Last-Event-ID` when its server supports that contract.
  Every event in the run needs its own stable SSE ID of up to 512 visible
  ASCII characters. Identical repeated events are ignored. A reused ID
  with a different payload is rejected.
- A replacement connection cancels the prior body and discards its queued
  frames. `session.disconnect` stops the current reader while leaving the
  session open. Closing the scope stops the reader and releases replay
  history. Rejected connection arguments leave the response with the host.

A disconnect retains the partial run and returns `disconnected`. Only a
server `RUN_FINISHED` event with a cancelled outcome sets the run status
to `cancelled`. The session accepts complete SSE frames and limits replay
history to 10,000 events or 8 million UTF-16 code units per run.
