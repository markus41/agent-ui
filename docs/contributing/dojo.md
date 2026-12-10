# The workbench dojo

The hosted playground and protocol simulator. One shared stage, three protocol
tabs, every surface driven by the shipped store, runtime and host element rather
than by a mock.

It is a **build output**, not a shipped application. The Agent Workbench product
lives in its own repository and consumes the published packages; this is where
the packages are exercised, reproduced and reported against.

```
pnpm docs:dojo     # build to tools/dojo/dist/
pnpm smoke:dojo    # build, then drive the built page in Chromium
node tools/dojo/serve.mts   # http://127.0.0.1:4178/catalog/dojo/
```

## Routes

Two, and only two. Both are load-bearing: the deployed site scopes a header
carve-out to exactly these patterns, so a third route would fall outside it.

| Route | What |
|---|---|
| `/catalog/dojo/` | the control page |
| `/catalog/dojo/frames/*` | every sandboxed `ui://` widget document |

`scripts/vercel-build.mjs` mounts `tools/dojo/dist/` at `_site/catalog/dojo`.
`tools/dojo/serve.mts` serves the same tree at the same path locally, so the
smoke run and the deployed run are the same run.

## What each tab does

**AG-UI** replays a recorded event log through a real `createAgentRunStore` and
the real projections — `toTranscriptEntries`, `toToolCallCardProps`,
`toReasoningPanelProps`, `toTaskListItems`, `toSurfaceState` — bound onto the
shipped elements with `bindAgentRun`. The scrubber plays, pauses, steps and
seeks. A pending approval renders a real `ApprovalCard` whose Approve and
Decline controls are host-owned light DOM in its `actions` slot, wired to the
documented controlled-mode path: a `STATE_DELTA` under `approvals/<toolCallId>`.

**A2UI** validates a pasted payload with `parseA2UIMessage` and applies it to a
real `createA2UIRuntime` over `toA2UICatalog(getCatalog())`. A refused message
is reported with the runtime's own JSON pointer and message, and the surface
built so far stays on screen — the refusal is the payload's, not the harness's.

**MCP Apps** fetches a widget document from the frames route, turns it into a
`ui://` resource with `createUiResource`, runs it through
`createMcpAppHostPlan`, and frames it with `<aui-app-host>`. The CSP, the
`allow` list and the sandbox tokens all come from `buildMcpAppCsp`,
`buildIframeAllow` and `buildSandboxTokens`; nothing here writes a policy
fragment. The capability prompt is the dojo's own, in its light DOM, because the
element deliberately does not own consent.

## The shared stage

Theme, density, text scale, reduced motion, high contrast, locale and palette,
in one persistent bar every tab inherits. Each axis is written onto the tab's
**stage element** as an attribute or a custom property — never into
`localStorage`, so two stages can hold different settings on one page and no
other tab in the browser can change what you are looking at.

`dir` comes from the library's own `directionForLocale`, and the locale is
published through `setLocaleContext` so components format dates and numbers in
it too, not merely lay out in it.

One constraint worth knowing: `getLocaleContext` walks from a node straight to
its `getRootNode()` and skips intermediate light-DOM ancestors
(`packages/core/src/localization.ts:95-111`), so a provider on the stage `<div>`
alone never reaches the components inside it. `applyStage` therefore publishes
on the stage element **and** on the document. `dir`/`lang` are genuinely
per-stage; the formatting locale is page-wide until that resolution changes.

High contrast is a stage preview, not a ratified axis: `prefers-contrast: more`
is a later wave, so `more` re-points two subtle tokens at their already-declared
strong siblings and invents no colour.

## Simulation

Two different things, deliberately not one control:

- **Hold** overrides the `state` prop a projection computed, so you can sit
  inside `loading`, `streaming`, `error` or `offline` and look at it. It is an
  override and the page says so.
- **Inject** is real. A malformed frame goes through `dispatchJson` and is
  refused by `safeParseAgUiEventJson`; a transport failure goes through
  `failTransport` and reaches `offline` by `toSurfaceState`'s own rules.

**Step delay** delays the dispatch, not the render. A simulator that renders
instantly and then waits is measuring nothing.

An injected event, or a decision you make, puts the store **ahead of the
recording**. The page says so, and the next step or seek returns to the
recording and discards it.

## Incremental update

Every element is created once. A step dispatches into the store; the store
notifies; each `bindAgentRun` binding re-projects and assigns only the props
that actually changed. Nothing is unmounted at any step, in either direction.

Scrubbing backwards restores a kept snapshot: dispatching step *n* returns
snapshot *n*, which `replay.ts` keeps, so seeking anywhere already visited is
one `store.reset` — O(1), one notification, no intermediate render. Forward past
the frontier is a real `dispatch`.

A stage change reaches the bindings the same way: `reproject()` re-notifies with
the *same* snapshot, so every projection re-runs and only the changed prop is
assigned.

**If you add to a tab, keep this property.** `replaceChildren` on a mounted
example subtree is the thing this surface exists not to do.

## Scenarios

The dojo **consumes** the published scenario corpus; it does not define it. The
corpus and its index belong to the lane that owns `fixtures/**` and
`tools/protocol-acceptance/**`.

`tools/dojo/src/scenario-source.ts` is the **only** place the index's path, its
field names and its category vocabulary appear. Re-pointing the dojo when the
index lands is a one-file change. The build reads the first candidate path that
exists, publishes it as `scenario-index.json`, and copies every fixture file it
names — refusing any path outside `fixtures/` and `tools/protocol-acceptance/`.

When the index is absent, the dojo renders its **empty state** naming what is
missing and what to do about it, and every tab runs its built-in example through
the same real code path a published scenario will. "No scenarios published yet"
is a real state of this system, not a build failure.

## Capture

**Copy share link** puts the tab, the stage, the simulation and the active tab's
payload in the URL fragment, base64url over UTF-8 JSON — the docs site's own
`encodeState` mechanism, extended from one component's props to the whole
combination.

**Export fixture** writes one JSON document holding a corpus-shaped `fixture`
(with the `$comment` provenance field the corpus already uses, the payload under
that protocol's key, and the terminal state **captured** from the real store or
runtime) plus an `indexEntry` in the published index's own shape, ready to paste.
The dojo's own reproduction data — stage, simulation, selected component — sits
under a namespaced `dojo` key so the corpus contract stays the other lane's.

## Adding a widget

1. Write the document in `tools/dojo/frames/`. It must be an HTML5 document and
   must run under `default-src 'none'` with `connect-src 'none'`: no external
   script, no fetch, no font, no image. Colours are `--aui-*` tokens with the
   shipped literal as the fallback — the frame is a separate document and does
   not inherit the host's stylesheet, so the fallback is what paints.
2. Add an entry to `BUILTIN_WIDGETS` in `tools/dojo/src/builtin.ts`.
3. Speak the host channel: post `{ channel: 'aui-app-host', kind: 'ready' }`,
   then `capability-request` or `error` as the scenario needs.

A widget whose only path to a capability request is a click cannot be observed
from outside: the frame is an opaque origin and nothing can reach in to press
the button. Ask on load as well.

## Gotchas this build has already paid for

- **`tsconfigRaw` in `build.mjs` is not optional.** Without it esbuild applies
  `tsconfig.base.json`'s `paths` to the dojo's `.ts` files and resolves
  `@ahling_dev/agent-ui-core` to `src`, while the pre-built component `.js` files
  resolve the same specifier to `dist`. Two module instances, two component
  registries, and `getCatalog()` returns the empty one — every A2UI payload then
  fails with `component SurfaceShell is not registered`.
- **`tsc -b --force` overwrites `packages/core/dist`.** `packages/core/tsconfig.json`
  emits JS into `dist`, so a forced build replaces `scripts/build-packages.mts`'s
  esbuild output and leaves unresolved `./x.css?inline` imports. Re-run
  `pnpm build:packages` after any forced `tsc -b`.
- **`[...element.style]` throws under the test environment.** happy-dom's
  `CSSStyleDeclaration` is not iterable; read it by index through
  `length`/`item`.
- **The A2UI editor holds the whole message stream.** Applying it replays into a
  fresh runtime, because a surface id is unique for a runtime's lifetime and
  re-applying into the same one answers `SURFACE_EXISTS` on the second Apply.

## Gates

| Command | What it proves |
|---|---|
| `pnpm typecheck` | `tools/tsconfig.json` already includes `tools/dojo/`, so no reference changes |
| `pnpm gate` | typecheck plus the whole suite, including `tools/dojo/src/*.test.ts` |
| `pnpm docs:dojo` | the build; run it twice and the output is byte-identical |
| `pnpm smoke:dojo` | the three protocol paths, driven through the built page over HTTP |

Every guard in this lane was demonstrated failing before it was trusted. A green
test that never could have failed is worse than no test.
