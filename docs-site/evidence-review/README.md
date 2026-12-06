# Evidence review example

Run `AUI_SHOWCASE_PORT=4215 pnpm docs:showcase` from the repository root and
open <http://127.0.0.1:4215/catalog/evidence-review/>. The showcase server
binds to loopback. The regular documentation build omits the example.

The Route board and Departure detail use the same comparison recipe. Choose
Wipe and press the arrow keys or drag its range control. Open a finding or a
storyboard source and use Back or Escape to return to it. The two exceptional
storyboard entries explain the dimension mismatch and missing frame in text.

The host owns selection, focus and the decision. The review composes the
shipped StatusPill, FactGrid, Timeline, DiffView, ActionCard and DecisionLog.
Keep or discard each change, inspect its impact and record a simulated
decision. The receipt keeps that exact source revision and the selected
changes. Its execution state stays “Not run”.

The comparison reports embed local captures and open offline. The replay is
a six-second sequence of the two proposed frames with a text transcript.
All frames, revisions, times and decisions are fictional. The capture
renderer and evidence records live in this repository.

Regenerate the five stills with `node docs-site/evidence-review/capture-fixtures.mjs`.
Use the same pinned Chromium as the repository's Playwright checks. The
replay shows `route-board-after.png` and `departure-detail-after.png` for
three seconds each, with a hard cut between them.
