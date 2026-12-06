# Visual regression

For anyone whose change moved a pixel, or who needs to record a baseline. A
screenshot baseline is a picture of one operating system's font rasterizer, so
this repository has exactly one recording environment and makes every verifier
be that environment. Read this before running the suite natively and concluding
that everything regressed.

## The one environment

[`tools/visual/in-linux.mts`](../../tools/visual/in-linux.mts) runs the suite
inside `mcr.microsoft.com/playwright:v<version>-noble`. The tag is derived from
the installed `@playwright/test` version rather than hardcoded, so bumping
Playwright cannot leave the container on an older Chromium than the config
pins. `.github/workflows/gate.yml` invokes the same script, so a baseline
recorded locally is byte-comparable in continuous integration (CI).

The script bind-mounts the repository at `/work` and masks each workspace
`node_modules` with a named Docker volume, because `esbuild` ships a
platform-native binary and a host install would be the wrong platform inside
the container. Those volumes are namespaced per run and removed afterwards; the
content-addressed pnpm store is shared. Inside the container it installs pnpm
10.17.1, runs `pnpm install --frozen-lockfile`, `pnpm build:packages`, then
`playwright test` with any arguments you passed through.

`CI=1` is always set. Playwright writes a missing snapshot silently and reports
a pass outside CI; measured on 2026-08-18, a plain verification run took the
screenshot count from 1258 to 1296 and exited zero without saying so. Under
`CI=1` an unintended gap fails instead of healing.

## Two checks, in this order

1. **Determinism.** [`visual.spec.ts`](../../tools/visual/visual.spec.ts)
   renders each cell twice in the same run and compares the buffers with
   `.equals()`. This ran alone, recording nothing, until every cell passed on
   Linux and on Windows, which is why `EXCLUDED_CELLS` is empty. A baseline
   comparison alone cannot tell "this cell regressed" from "this cell never
   renders the same thing twice", and those need opposite responses.
2. **The baseline**, under `tools/visual/__screenshots__/`, compared with
   `maxDiffPixels: 0` and `threshold: 0`. Zero tolerance is affordable only
   because determinism was established first.

Baselines are flat and human-readable:
`<Entry>--<theme>--<brand>--<mode>--<state>.png`. The path template deliberately
omits `{platform}` and `{projectName}`. With `{platform}` in it, a native
Windows run would find no baseline and quietly record a second set nobody
inspects; without it, that run fails loudly against the Linux baseline, which is
the correct answer to verifying in the wrong environment.

## Pinned rendering

[`playwright.config.ts`](../../playwright.config.ts) pins everything that could
make one cell render differently twice: Chromium only, viewport 1280x800,
`deviceScaleFactor: 1`, `reducedMotion: 'reduce'`, `timezoneId: 'UTC'`,
`locale: 'en-US'`, and `retries: 0`. Reduced motion has a stated coverage
boundary: the components' `prefers-reduced-motion` branch is the only one this
suite ever verifies.

## The other two browser specs

- [`axe-layout.spec.ts`](../../tools/visual/axe-layout.spec.ts) runs the two
  axe rules jsdom cannot judge — `color-contrast` and `target-size` — which are
  disabled by name in the Vitest accessibility guard. A violation found here is
  reported, never suppressed: changing a token to make it green is a design
  decision with a blast radius across every component.
- [`geometry-stability.spec.ts`](../../tools/visual/geometry-stability.spec.ts)
  measures the mounted host box in `loading` and `streaming` against `ready`,
  with a 1px tolerance, so a surface cannot reflow as its data arrives. Known
  debt lives in
  [`geometry-stability-baseline.ts`](../../tools/visual/geometry-stability-baseline.ts)
  as a ratchet: a new tuple is a regression, and a tuple that stops moving is
  stale and must be deleted. Magnitudes are intentionally absent so a larger
  movement cannot be mistaken for an accepted size.

## Recording a baseline

```bash
node tools/visual/in-linux.mts                     # verify against baselines
node tools/visual/in-linux.mts --update-snapshots  # re-record them
```

Re-record only after you have read the diff and decided the new pixels are
correct. `pnpm visual` runs the same specs on your own machine against
Playwright's own Chromium download; use it for a quick look, not for baseline
comparison off Linux.

## Reading a CI failure

`gate.yml` runs [`scripts/summarize-playwright.mts`](../../scripts/summarize-playwright.mts)
after the suite, always. It appends a passed/failed/flaky/skipped/duration table
to the job summary, and for each failed cell that produced expected and actual
images it decodes both and prints the shape of the change — the differing pixel
count, the bounding box, and the differing rows and columns as ranges. That
block is printed into the job log as well, so a failure can usually be read
without downloading anything. Container paths under `/work/` are remapped onto
the checkout first.

The job also uploads `visual-results.json` and `visual-results.xml` for 30 days,
and any diff PNGs for 7 days, guarded by a `hashFiles` check so a failed
container with no diff does not create an empty artifact.

## `AUI_CHROMIUM_EXECUTABLE`

This variable belongs to
[`playwright.widgets.config.ts`](../../playwright.widgets.config.ts), the
`pnpm smoke:widgets` gate, not to the visual suite. On an image that ships its
own Chromium instead of Playwright's pinned download, point it at that binary.
The path stays in the environment because a machine-absolute path is never a
committed value here.

## The clean-visual check

`pnpm verify:clean-visual` is part of `pnpm test`, not of the browser suite. It
deletes every package `dist`, rebuilds from nothing, and asserts the harness
page still builds, starts with a doctype and contains a real component — so a
build that only worked because of a stale artifact fails in the fast lane.

## Related

- [Gates](gates.md) — where the visual job sits in CI.
- [Guards](guards.md) — the checks that do not need a browser.
- [Commands](commands.md) — `visual`, `visual:linux` and `smoke:widgets`.

## Re-recording baselines from CI

When a visual change is intended (a state redesign, a token change) and no
local Docker is at hand, run the `visual baselines` workflow
(`.github/workflows/visual-baselines.yml`) on the branch: Actions → visual
baselines → Run workflow, pick the branch, state the reason. It re-records
`tools/visual/__screenshots__` and the geometry-stability baseline inside the
same pinned Linux image the gate uses and pushes one commit to the branch;
the gate on that push proves the recording.

The recording commit is pushed with the workflow's own token, and GitHub does
not start workflows for pushes made that way, so the gate does not run on it
by itself: push any real follow-up commit (the status update that records the
re-recording is the natural one) and the gate runs on that head.
