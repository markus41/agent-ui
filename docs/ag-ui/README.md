# Streaming runs: AG-UI

AG-UI (Agent-User Interaction protocol) is how an agent tells a host what is
happening while a run is in flight. `@ahling_dev/agent-ui-ag-ui` accepts those
events at one boundary, validates them, and folds them into a single immutable
run snapshot that a surface can render. The official `@ag-ui/core` software
development kit (SDK) is exact-pinned and confined to one file, so SDK types
never reach a component: everything past the boundary is a framework-owned view
model. Nothing in the package reads the clock, generates identifiers, or touches
a document object model (DOM) global, so the same event sequence always produces
the same snapshot.

```mermaid
flowchart LR
    transport@{ shape: lean-r, label: "Transport\nSSE, WebSocket, fetch" }
    boundary@{ shape: hex, label: "protocol.ts\nthe only @ag-ui/core import\nvalidate · normalize · limit" }
    reducer@{ shape: subproc, label: "reducer.ts\npure, deterministic\nevent + snapshot → snapshot" }
    store@{ shape: cyl, label: "store.ts\ndispatch · subscribe · selectors" }
    surfaces@{ shape: procs, label: "Catalog surfaces\ntranscript, tool-call-card,\nreasoning-panel, task-list" }
    rejected@{ shape: odd, label: "Rejected frame\nnamed reason, run unchanged" }
    transport --> boundary
    boundary -- accepted AgUiEvent --> reducer
    boundary -. fails validation .-> rejected
    reducer --> store
    store -- run snapshot --> surfaces
```

One boundary file imports the SDK; everything to its right is framework-owned
and never reads a clock, mints an identifier or touches the DOM.

## Start here

| You want to… | Read |
|---|---|
| **Render a live run in a host app** | [Quick start](quick-start.md), then [State store](state-store.md) |
| **Know which events are accepted and what is rejected** | [Event boundary](event-boundary.md) |
| **Understand what a snapshot contains and how it changes** | [Reducer](reducer.md) |
| **Apply or debug a `STATE_DELTA`** | [JSON Patch](json-patch.md) |
| **Render an approval a host drives through shared state** | [State store](state-store.md), controlled mode |
| **Render a snapshot with a catalog component** | [Projections](projections.md) |
| **Look up an export's signature** | [Reference](reference.md) |

## The pages

1. [Quick start](quick-start.md) — a store, a subscription, and a consumed
   transport in about twenty lines.
2. [Event boundary](event-boundary.md) — the pinned SDK version, the accepted
   event vocabulary, normalization, limits, and what fails validation.
3. [Reducer](reducer.md) — the run snapshot shape, what each event family
   changes, sequence rules, and batch determinism.
4. [State store](state-store.md) — dispatch, subscribe, selectors, and the
   transport consumer that drives them.
5. [JSON Patch](json-patch.md) — the RFC 6902 subset, pointer rules, bounds,
   and failure behaviour.
6. [Projections](projections.md) — snapshot to component props, the unknown-tool
   degradation, the projection registry, and `bindAgentRun`.
7. [Reference](reference.md) — every public export, one line each.

## Vocabulary

| Term | Meaning here |
|---|---|
| **Event** | One validated AG-UI frame, typed as `AgUiEvent`. |
| **Snapshot** | An `AgentRunViewModel`: the whole run state after some prefix of events. |
| **Run** | One agent execution, opened by `RUN_STARTED` and closed by `RUN_FINISHED` or `RUN_ERROR`. |
| **Issue** | A non-throwing diagnostic (`AgUiValidationIssue`) retained on the snapshot. |
| **Carryover** | Opaque provider-encrypted reasoning material a host stores and returns unread. |
| **Projection** | A pure mapping from a snapshot to the props one catalog component accepts. |

Package source: [`packages/ag-ui/src`](../../packages/ag-ui/src).
Sibling sections: [Components](../components/README.md),
[A2UI](../a2ui/README.md), [Contributing](../contributing/README.md).
