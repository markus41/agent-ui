# Application task outcome evaluation

Six synthetic tasks cover two source, two approval, and two artifact journeys.
They are bounded, agent-authored compositions of retrieved recipes, not six
independent model generations or a model-quality benchmark. Recipe choices are
explicit agent decisions after retrieval; the harness does not silently call
the highest search hit the correct design. No numeric task-success score is
assigned.

## Reproduce

Build/install a package containing the catalog CLI, then run:

```sh
node tools/task-outcomes/run.mts
# Optional explicit installed CLI and output directory:
node tools/task-outcomes/run.mts path/to/core/dist/mcp-server/catalog-cli.js .scratch/task-outcomes
# Verify both comparison panes and their surrounding layout without overrides:
node tools/task-outcomes/recipe-fit.mts .scratch/task-outcomes
```

Requires the repository's existing esbuild, Playwright Chromium and axe-core
dependencies. Does not download a browser or install packages. Reads only the
provided installed catalog; creates evaluation artifacts in the output folder.
No service, production data or application action is used.

Each task records exact CLI stdin/response/exit traces, returned composition,
component schemas and props validation. It bundles the returned imports and
mounts the returned properties, then observes the actual components at 1280 and
420 pixels with reduced motion. Outputs include screenshots, required text,
document horizontal overflow, unregistered elements, browser errors, axe WCAG
2/2.1 A-AA findings, Tab traversal to the following control, and representative
keyboard/click events. This does not measure normal-motion performance, screen
reader usability, internal overlap comprehensively, or application completion.

`manifest.json` records catalog and recipe hashes, artifact and package-manifest
versions, Node version, and source commits when run inside Git checkouts.
Version mismatches remain visible rather than being relabeled as current.

## Observed baseline

Machine-readable observations: [evidence/baseline.json](evidence/baseline.json).
Exact retrieval and validation calls: [evidence/tool-traces.json](evidence/tool-traces.json).

This run rebuilt the component packages and catalog from source `2a031b69`
and used that same commit's harness. Both the catalog artifact and package
manifest identify as **0.13.0**. Node was the repository-pinned **24.18.1**.
The committed hashes identify the evaluated local artifacts; this is not a
receipt for a published package or a consuming application.

All 21 supplied component-props payloads validated. Across the 12 views,
required text appeared, components registered, no page errors or document
horizontal overflow were observed, axe reported no selected-rule violations,
and Tab reached the following control within the 30-step bound. These are
component observations, not six completed application workflows.

| Task | Actual observation | Failure disposition / remaining proof |
|---|---|---|
| Sourced answer | Enter on UPGRADING.md emitted `aui-source-activated` with `doc-1`; partial answer remained visibly in progress. | Host must resolve the correct authorized document and announce real completion. |
| Sourced follow-up | Selecting the suggestion emitted `summarize`; the typed question remained unchanged. | Host must map suggestions and task context deliberately; no retry persistence was proved. |
| Approval review | Enter on Don't run it emitted `aui-tool-action`/`decline`. The card remained pending and tool remained awaiting approval. | Wire real host acknowledgement and decision identity. Current-artifact retrieval put approval-checkpoint fourth, behind unrelated recipes; selection guidance still needs improvement. |
| Declined action | Decline and budget reason were readable; no action control entered the Tab path. | Static snapshot only; real cancellation history remains unproved. |
| Artifact export | Enter on Open emitted a request containing only `title: Q3 summary.xlsx`. | Host-owned artifact/version identity and a real file resolver remain necessary. |
| Artifact change review | Before/after content and explanation rendered; no apply/reject or base-version identity exists in this recipe. | This is a comparison recipe, insufficient for version-aware editing. Use the artifact contract work; do not rename the comparison fixture into task completion. |

## Agent visual review and human disposition

Agent inspected narrow screenshots of the sourced answer, follow-up, approval
review and artifact change review. The source and approval views preserve the
shared dark canvas, readable text, spacing and clear primary controls. The
420-pixel code-and-preview view now stacks both comparison panes above the
explanation. The progress label is visible, and neither pane extends into the
explanation or the following sentinel control. At 1280 pixels the panes sit
side by side. [The geometry receipt](evidence/recipe-fit.json) records both
panes as visible with no internal overlap, content escaping the diff, or
document overflow at either width. It measures the unmodified composition and
stylesheet from the rebuilt artifact; no CSS injection or recipe override is
used. This closes the earlier narrow-layout overlap observation and retains
visual review alongside structural probes.

An initial harness mistake used nonexistent canvas token names, producing a
white canvas under dark component tokens and contrast failures. The harness was
corrected to the existing `--aui-text` and `--aui-surface-base` contract.
The current six-task run retains that correction; the harness mistake is not
attributed to the framework.

**Human review has not occurred.** The rubric below is a proposed checklist,
not a human-approved standard. Application-owner review, real screen-reader
checks, native application proof, normal-motion review and host recovery are
still outstanding. Screenshot sentinel buttons and task headings belong to
the evaluation harness, not the proposed product UI.

For each task a reviewer records: whether the intended result was achieved;
whether evidence/identity and acknowledgement are truthful; whether keyboard
and assistive-technology recovery work; whether layout, typography, hierarchy
and states match existing application quality; required manual corrections;
and the next concrete failure disposition. Preserve unknowns and separate
agent observations from named human sign-off. Run repeat generations only with
recorded model, prompt and settings; do not infer variance from these fixtures.
