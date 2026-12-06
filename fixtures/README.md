# Fixtures

Recorded protocol streams, replayed by tests so a protocol or reducer change
arrives as a reviewed diff instead of a hand-edited expectation.

This file is for anyone **adding or editing** a fixture. It records the things
the format does not enforce and the two edits that look right and are not.
For what each scenario covers, read [`scenarios.json`](scenarios.json) — it is
the index, and it already names each corpus's directory, its replaying test,
and what it is dispatched through.

## Layout

| Directory | Holds | Replayed by |
|---|---|---|
| `ag-ui/` | AG-UI event streams folded into one run snapshot | `packages/ag-ui/src/golden-fixtures.test.ts` |
| `a2ui/` | A2UI message sequences, at two layers | `packages/a2ui/src/protocol-fixtures.test.ts` (parse) and `tools/protocol-acceptance/a2ui-golden-fixtures.test.ts` (runtime) |
| `mcp-apps/` | Host context and style-variable captures | the `*.fixture.test.ts` files in `packages/mcp-apps/src/` |
| `guards/` | Inputs for guard suites under `tools/guards/` | the owning guard |
| `scenarios.json` | The index: scenario id → files → expected terminal state | consumed by the dojo picker and replay assertions |

There are **two** files named `scenarios.json` and they are unrelated. The one
at this directory's root is the cross-protocol index described below.
`mcp-apps/app-host/scenarios.json` is a local manifest for that folder's
hand-written HTML apps — the ones a host has to survive framing — and is read
by `app-host.test.ts` and the dojo, not by the index consumers. Editing the
wrong one is a quiet way to make a change that appears to do nothing.

`a2ui/` fixtures are discriminated by their `layer` field, **not** by filename.
A `"parse"` fixture goes message-by-message through `parseA2UIMessage`; a
`"runtime"` fixture is folded through `createA2UIRuntime().apply`. The two are
not interchangeable, and running the wrong tool over one silently reinterprets
it at the wrong layer.

## `expected` is generated, never hand-typed

This is the rule the corpus exists to uphold: an expectation you typed is a
record of what you believed, and an expectation the reducer produced is a
record of what it does.

```bash
pnpm snapshot:ag-ui
```

```bash
pnpm snapshot:a2ui
```

`snapshot:a2ui` builds the packages first because the script imports the
built `packages/core/dist` component entries; `snapshot:ag-ui` reads
`packages/ag-ui/src` directly and needs no build. The A2UI script also touches
`"runtime"` fixtures only.

Both preserve the hand-written fields and rewrite only the computed ones. Read
the diff before committing a regeneration — "it says updated" is not the same
as "only what I expected moved". A regeneration that rewrites a fixture you did
not touch is a finding to raise, not a diff to commit: it means a behaviour
change reached further than the change you were making.

## `$comment` carries the provenance

Every fixture may open with a `$comment` recording why the scenario exists and
what it would catch. It is the only place that reasoning survives — a diff
shows what an expectation became, never why anyone wanted it.

The snapshot scripts preserve `$comment` deliberately. They did not always:
`snapshot-ag-ui.mts` silently dropped it from every fixture it touched until
2026-09-03, caught by reading a regeneration diff rather than trusting its
summary line.

## `events: []` is deliberate on the transport-failure fixtures

Three AG-UI fixtures carry an empty `events` array and a `transportFailure`
block instead:

- `transport-failure-before-run-started`
- `transport-abort-before-run-started`
- `transport-failure-while-interrupted` (this one has events, and refuses)

**This is not an unfinished fixture.** A transport failure is not an AG-UI
event and cannot be expressed as one. It is an out-of-band call —
`recordAgUiTransportFailure` — that `consumeAgUiEvents` makes when its source
throws or is aborted, which is precisely why the `transportFailure` field
exists. `replay()` folds `events` first, then applies it, so `expected`
reflects the failure even though no event describes it.

The two zero-event fixtures record a failure arriving **before** `RUN_STARTED`:
a backend that is down. That case used to be dropped silently, making a dead
backend indistinguishable from one that connected and sent nothing (#182). If
you are tempted to "fix" the empty array by inventing a `RUN_STARTED`, you
would delete the only coverage of that edge.

## `REQUIRED_FIXTURES` is a floor, not a list of what runs

`packages/ag-ui/src/golden-fixtures.test.ts` discovers fixtures by reading the
directory, so a new file is replayed the moment it lands — there is no
registration step.

`REQUIRED_FIXTURES` is a separate, stronger claim: these scenarios must never
silently leave the corpus. Deleting or renaming one fails the suite instead of
quietly reducing coverage. Add a scenario there when losing it should be a
build failure rather than a judgement call.

## Editing `scenarios.json`

Two traps, both of which cost a revert.

**Do not round-trip it through `JSON.parse`/`JSON.stringify`.** The file uses
compact single-line arrays:

```json
"files": ["fixtures/ag-ui/tool-call-success.json"],
"toolCallStatuses": ["waiting"],
```

`JSON.stringify(doc, null, 2)` expands every one of them. Adding two scenarios
that way produced **170 insertions and 42 deletions** — every unrelated entry
reformatted and the actual change buried where no reviewer could find it. The
same two scenarios inserted as text were **28 insertions, 0 deletions**.

**Anchor a scripted edit on the scenario `id`.** A `terminalState` block is not
unique — several interrupt scenarios end in byte-identical state:

```json
"terminalState": {
  "status": "interrupted",
  "toolCallStatuses": ["waiting"],
  "validationIssueCount": 0,
  "interruptCount": 1
}
```

Find the `id`, then the next entry terminator after it.

`terminalState` is a compact summary **derived** from the fixture's own
`expected`, not a second source of truth. If they disagree, `expected` wins and
the index is wrong.

## Adding a fixture

1. Write the file with `$comment`, `name` (matching the filename), a
   `description`, the input, and `"expected": null`.
2. Run the generator for that corpus and read the diff. Only your file should
   move.
3. Add it to `REQUIRED_FIXTURES` if its loss should break the build.
4. Add a `scenarios.json` entry, as text, anchored on an `id`.
5. Run the replaying test.
