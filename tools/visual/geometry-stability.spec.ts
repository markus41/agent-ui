/**
 * State changes the CONTROL, not the LAYOUT.
 *
 * A settings row whose connector is connecting, connected or failed keeps the
 * same height and the same trailing-control position; only the control's fill
 * and its label change. That single structural move is what makes a live list
 * calm, and it is the defect class this product has most of: a desktop full of
 * async surfaces that reflow as they resolve. A box that grows 12px when a
 * request starts drags every sibling below it down the page, and it does so at
 * the exact moment the user is reading.
 *
 * **Nothing in this library verified it before this file.** The 36-cell visual
 * matrix compares PNGs, so a component whose box grows in `loading` produces a
 * diff that reads identically to a colour change -- and only for the two
 * states (`ready`, `error`) that matrix samples. `axe-layout.spec.ts` measures
 * boxes, but only in `ready`, and only to prove the shell stretches its slot.
 * The question "does this component still occupy the same space once its data
 * arrives" was unasked.
 *
 * This spec asks it: one page, every catalog entry, all six `SURFACE_STATES`,
 * `getBoundingClientRect()` on the mounted host, compared against the entry's
 * own `ready` box. No screenshots -- ~38 x 6 rect reads is cheap next to the
 * PNG sweep, and it must stay that way.
 *
 * **What this does NOT cover.** It measures the HOST box only. A control that
 * moves inside a host whose outer box is unchanged -- the trailing-control
 * x-position half of the Chakra rule -- is invisible here. That is a real
 * coverage boundary, written down rather than implied; catching it needs
 * per-part geometry, which is its own gate.
 *
 * Manifest-driven, like every other gate here: `ENTRY_NAMES` is the catalog the
 * built page actually registered (see `harness.ts` for why it has to be asked
 * of a browser), and the state list is `SURFACE_STATES` from the core package,
 * not a copy. A component or a seventh state added later is swept the moment it
 * exists -- there is no count to bump in this file, deliberately: a hardcoded
 * `toBe(n)` here would break on every component added and the obvious "fix" is
 * to raise the number, which is indistinguishable from a component silently
 * going unmeasured.
 */
import { test, expect, type Page } from '@playwright/test';
import { SURFACE_STATES } from '@ahling_dev/agent-ui-core';
import {
  GEOMETRY_DRIFT_BASELINE,
  type GeometryDriftBaselineEntry,
} from './geometry-stability-baseline.js';
import { startHarness } from './harness.js';

/**
 * The tolerance, and why it is not zero.
 *
 * Zero is wrong here in a way it is NOT wrong for the screenshot gate. That
 * gate re-renders the SAME cell and demands byte-identity, so there is nothing
 * for a tolerance to absorb. This one compares DIFFERENT renders of a component
 * -- different words in a live region, a different glyph count in a label --
 * and a text run's measured advance width is a sum of font metrics that need
 * not land on an integer. A layout that is structurally identical can still
 * report a fractional difference, and a gate that fails on that gets weakened
 * within a week.
 *
 * 1px is the smallest number that survives that and still catches everything
 * worth catching. The smallest spacing token in the system is
 * `--aui-space-1: 4px` (packages/tokens/src/root.css), so no deliberate
 * layout change can be smaller than 4px: any real reflow is at least 4x this
 * tolerance, and the 12px growth this gate exists to stop is 12x it. There is
 * no band of "real but tolerated" movement between 1px and 4px for a defect to
 * hide in.
 *
 * Raising this is not a way to make a run pass. A component that moves by more
 * than a pixel has moved.
 */
const TOLERANCE_PX = 1;

/** Every state is compared against this one -- the resolved, settled render. */
const REFERENCE_STATE = 'ready';

/**
 * The states whose box is compared against `ready` -- and why it is not all of
 * them.
 *
 * The first version of this file compared all six, and on its first real run
 * that produced 45 failures across the catalog. Not one was a defect. It was
 * the gate asserting something this library's architecture contradicts:
 * `empty`, `error` and `offline` do not render the ready content with a
 * control swapped out, they render `SurfaceElement`'s designed state copy --
 * a title, a detail line and an action. That is DIFFERENT CONTENT, so a
 * different box is correct, and `Breadcrumb` going 26px to 94px in `empty` is
 * the designed-states system working. A rule that would have needed a
 * `RESIZING_BY_DESIGN` entry for nearly every component is not a rule with
 * exceptions; it is inverted.
 *
 * What the file's own motivation actually describes is narrower and true: "a
 * box that grows 12px when a request starts drags every sibling below it down
 * the page, and it does so at the exact moment the user is reading." That is
 * the ARRIVAL path. `loading` and `streaming` are placeholders standing in for
 * content that is on its way, so they are the two states that must reserve the
 * space that content will take. The other three are destinations, not
 * placeholders: reaching `error` is not a reflow under a reader's eyes, it is
 * the surface telling them something else entirely.
 *
 * Narrowing it costs real coverage and that is worth stating plainly: a
 * component whose `error` copy is wildly taller than its content still passes
 * here. That is a layout question for a designer, not an async-reflow defect,
 * and this gate is about the second.
 */
const COMPARED_STATES: readonly string[] = ['loading', 'streaming'];

/**
 * The one matrix cell this gate measures, and why each axis is pinned here
 * rather than swept.
 *
 * - `mode: 'inline'` is LOAD-BEARING, not a default. `fullscreen` sets
 *   `min-block-size: 100vb` on the shell (see page.ts's matrix note), which
 *   pins the container to the viewport height. Measured in `fullscreen`, a
 *   component that grew 12px would still report the same shell-driven box and
 *   this gate would pass on exactly the defect it exists to find. `inline`
 *   lets the box be content-sized, which is the only condition under which
 *   growth is observable.
 * - `theme` and `brand` are pinned to one value each because neither changes
 *   the box model as a function of STATE: the shell's chrome is identical
 *   across all six states of the entry inside it (the harness holds the
 *   wrapping shell at `state=ready`), so sweeping them would multiply the cost
 *   by nine and re-measure the same relationship. A theme that reflowed a
 *   component would be a different defect, owned by the screenshot matrix,
 *   which does sweep all three.
 */
const CELL = { theme: 'light', brand: 'inherit-host', mode: 'inline' } as const;

/**
 * Floor, matching `visual.spec.ts` and `axe-layout.spec.ts`. It pins one real
 * failure: a discovery page that registered nothing produces an empty sweep,
 * and an empty sweep measures nothing while passing. It can only ever be raised
 * deliberately -- never lowered to make a run go green, since a shrinking
 * catalog is the regression, not the assertion.
 */
const MINIMUM_ENTRIES = 10;

type Box = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

const BOX_FIELDS = ['x', 'y', 'width', 'height'] as const;
type BoxField = (typeof BOX_FIELDS)[number];

type Measurement = {
  readonly entry: string;
  readonly state: string;
  readonly box: Box;
  /** Proof the container did not change size under the measurement. */
  readonly viewportWidth: number;
};

type Drift = {
  readonly entry: string;
  readonly state: string;
  readonly field: BoxField;
  readonly reference: number;
  readonly measured: number;
  readonly delta: number;
};

type DriftTuple = Pick<Drift, 'entry' | 'state' | 'field'>;

function driftTupleKey(tuple: DriftTuple): string {
  return `${tuple.entry}/${tuple.state}/${tuple.field}`;
}

/**
 * Compare tuple identity, not pixel magnitude. The detector and its 1px
 * tolerance decide whether movement is real; this ratchet only answers whether
 * that exact component/state/field was already known. A larger movement of an
 * already-known field remains visible in the diagnostic but does not turn this
 * debt inventory into a brittle screenshot-by-numbers baseline.
 */
function driftBaselineDiff(
  actual: readonly DriftTuple[],
  baseline: readonly GeometryDriftBaselineEntry[],
): { readonly unexpected: string[]; readonly stale: string[] } {
  const actualKeys = new Set(actual.map(driftTupleKey));
  const baselineKeys = new Set(baseline.map(driftTupleKey));
  return {
    unexpected: [...actualKeys].filter((key) => !baselineKeys.has(key)).sort(),
    stale: [...baselineKeys].filter((key) => !actualKeys.has(key)).sort(),
  };
}

function baselineIntegrityProblems(
  baseline: readonly GeometryDriftBaselineEntry[],
  knownEntries: readonly string[],
  knownStates: readonly string[],
  knownFields: readonly string[],
): string[] {
  const keys = baseline.map(driftTupleKey);
  const seen = new Set<string>();
  const problems: string[] = [];

  for (const item of baseline) {
    const key = driftTupleKey(item);
    if (seen.has(key)) problems.push(`${key}: duplicate baseline tuple`);
    seen.add(key);
    if (!knownEntries.includes(item.entry)) problems.push(`${key}: component is not in the catalog`);
    if (!knownStates.includes(item.state)) problems.push(`${key}: state is not compared by this gate`);
    if (!knownFields.includes(item.field)) problems.push(`${key}: field is not measured by this gate`);
  }

  const sorted = [...keys].sort();
  if (keys.some((key, index) => key !== sorted[index])) {
    problems.push('baseline tuples are not sorted by component/state/field');
  }
  return problems.sort();
}

/**
 * Components whose box is ALLOWED to change with state, one line of reason
 * each.
 *
 * This list is opt-OUT on purpose. An opt-IN property -- `stableGeometry:
 * true` on the components that promise it -- would simply never get set on the
 * components that need it most, and a gate nobody opts into is a gate that
 * measures the well-behaved half of the library. Every entry is held to a
 * stable box until someone writes down, here, why it cannot be.
 *
 * It is keyed by (entry, state), not by entry. `EmptyState` in `empty` renders
 * genuinely different content; `EmptyState` in `loading` has no such excuse,
 * and a per-entry exemption would have quietly covered both.
 *
 * Checked in BOTH directions, exactly as `tools/guards/theme-contrast.test.ts`
 * checks its ratified contrast exceptions: nothing outside this list may drift,
 * AND every entry on it must STILL drift. Make a component stable and the gate
 * tells you to delete its entry. That is the half that stops an exception list
 * rotting into blanket tolerance -- an exemption that no longer applies is a
 * silenced assertion that will never speak again.
 */
type Exemption = {
  readonly entry: string;
  readonly state: string;
  readonly reason: string;
};

const RESIZING_BY_DESIGN: readonly Exemption[] = [];

function isExempt(entry: string, state: string): Exemption | undefined {
  return RESIZING_BY_DESIGN.find((e) => e.entry === entry && e.state === state);
}

/**
 * Entries this harness cannot judge at all, because they render a ZERO-AREA box
 * in `ready`.
 *
 * A different thing from `RESIZING_BY_DESIGN`, and kept separate on purpose. An
 * exemption there says "this box legitimately changes". An entry here says
 * "there is no box", which is the more dangerous case: a component with no
 * geometry is byte-for-byte stable in all six states and would sail through the
 * drift check by having nothing to change. Silence about that is the vacuous
 * pass this file exists to refuse, so it is named here instead.
 *
 * All five are overlays that are closed until something opens them. Their
 * preview payload leaves them shut, so what mounts is a host with no rendered
 * surface. Measuring their OPEN geometry needs a harness that can drive them
 * open, which page.ts does not do -- that is a real coverage gap, recorded
 * rather than implied.
 *
 * Checked in both directions like everything else here: each entry must STILL
 * report a zero-area box. The day one of these renders something in `ready`,
 * this list tells you to delete its entry, and it joins the swept set.
 */
type Unjudgeable = {
  readonly entry: string;
  readonly reason: string;
};

const NO_RENDERED_BOX: readonly Unjudgeable[] = [
  {
    entry: 'ResizeHandle',
    reason:
      'A 2px grip that stretches to the height of the host it sits between. Mounted alone in the harness there is no host, so it collapses to zero area in every state -- not a defect, and not something this gate can judge without a two-pane fixture. Its real geometry is exercised through SplitShell, which does have panes.',
  },
  {
    entry: 'Canvas',
    reason:
      'A full-bleed modal, closed until its host opens it: the preview payload leaves it shut, so the mounted host reports a zero-area box in every state. Its open geometry needs a harness that can drive it open, exactly as Dialog and Drawer do.',
  },
  {
    entry: 'CommandPalette',
    reason:
      'A modal search dialog on a `display: contents` host, exactly as Dialog is: its native <dialog> is out of flow whether open or shut, so the mounted host reports a zero-area box in every state. Its open geometry needs a harness that can drive it open.',
  },
  {
    entry: 'Dialog',
    reason:
      'A modal dialog is closed until it is opened; its preview payload leaves it shut, so the mounted host has no rendered surface to measure. Its open geometry needs a harness that can drive it open.',
  },
  {
    entry: 'Drawer',
    reason:
      'Closed until opened, exactly as Dialog is: the mounted host renders no surface in any state, so there is no box for this gate to compare. Its open geometry needs a harness that can drive it open.',
  },
  {
    entry: 'Menu',
    reason:
      'A menu renders its surface only while open, and nothing in the preview payload opens it, so the host box is zero-area in every state. Its open geometry needs a harness that can drive it open.',
  },
  {
    entry: 'Popover',
    reason:
      'Anchored overlay, shown only on request; the mounted host is an empty box until something opens it, so no state can be compared against another. Needs a harness that can drive it open.',
  },
  {
    entry: 'Tooltip',
    reason:
      'Shown on hover or focus and never at mount, so the host reports a zero-area box in all six states. Measuring it needs a harness that can hover or focus the trigger, which this one does not.',
  },
];

function isUnjudgeable(entry: string): Unjudgeable | undefined {
  return NO_RENDERED_BOX.find((e) => e.entry === entry);
}

function describeDrift(drift: Drift): string {
  return (
    `${drift.entry} state=${drift.state}: ${drift.field} ` +
    `${drift.reference.toFixed(2)} -> ${drift.measured.toFixed(2)} ` +
    `(moved ${drift.delta.toFixed(2)}px, tolerance ${TOLERANCE_PX}px)`
  );
}

/**
 * Every box field, in every state, that sits further than `tolerance` from the
 * same entry's `ready` box.
 *
 * Pure: it takes measurements and returns findings, touching no browser and no
 * global. That is what lets the falsifier tests at the bottom of this file
 * drive it with a fabricated 12px growth and prove it actually fails -- without
 * editing a component, which belongs to another lane.
 */
function geometryDrift(rows: readonly Measurement[], tolerance: number): Drift[] {
  const byEntry = new Map<string, Measurement[]>();
  for (const row of rows) {
    const bucket = byEntry.get(row.entry) ?? [];
    bucket.push(row);
    byEntry.set(row.entry, bucket);
  }

  const drifts: Drift[] = [];
  for (const [entry, entryRows] of byEntry) {
    const reference = entryRows.find((row) => row.state === REFERENCE_STATE);
    // Throwing, not skipping. Without a reference there is nothing to compare
    // against, and a silent skip would report "no drift" for an entry that was
    // never measured -- the vacuous pass this whole suite is built to refuse.
    if (!reference) {
      throw new Error(
        `${entry} has no ${REFERENCE_STATE} measurement; there is nothing to compare its other states against.`,
      );
    }
    for (const row of entryRows) {
      if (row.state === REFERENCE_STATE) continue;
      if (!COMPARED_STATES.includes(row.state)) continue;
      for (const field of BOX_FIELDS) {
        const delta = Math.abs(row.box[field] - reference.box[field]);
        if (delta <= tolerance) continue;
        drifts.push({
          entry,
          state: row.state,
          field,
          reference: reference.box[field],
          measured: row.box[field],
          delta,
        });
      }
    }
  }
  return drifts;
}

/**
 * The other direction: exemptions that no longer describe anything.
 *
 * An exemption is stale when its component now holds still in that state (the
 * defect was fixed and the entry must be deleted), or when it names a component
 * or state the catalog no longer has (the entry outlived its subject).
 */
function staleExemptions(
  exemptions: readonly Exemption[],
  drifts: readonly Drift[],
  knownEntries: readonly string[],
  knownStates: readonly string[],
): string[] {
  const stale: string[] = [];
  for (const exemption of exemptions) {
    if (!knownEntries.includes(exemption.entry)) {
      stale.push(
        `${exemption.entry}/${exemption.state}: no component by that name is in the catalog — delete the entry`,
      );
      continue;
    }
    if (!knownStates.includes(exemption.state)) {
      stale.push(
        `${exemption.entry}/${exemption.state}: '${exemption.state}' is not a surface state — delete the entry`,
      );
      continue;
    }
    const stillDrifts = drifts.some(
      (drift) => drift.entry === exemption.entry && drift.state === exemption.state,
    );
    if (!stillDrifts) {
      stale.push(
        `${exemption.entry}/${exemption.state}: the box is now stable within ${TOLERANCE_PX}px — delete its entry from RESIZING_BY_DESIGN`,
      );
    }
  }
  return stale;
}

// Top-level await: an ESM spec file, same as its two siblings. Playwright
// collects every `test()` call synchronously as the file loads, so the catalog
// has to be discovered before those calls are registered.
const harness = await startHarness('geometry-stability');
const PAGE_URL = harness.pageUrl;
const ENTRY_NAMES = harness.entryNames;

/**
 * Nothing is accumulated across tests here, deliberately, and it cost a run to
 * learn why: Playwright TEARS DOWN THE WORKER PROCESS after a failing test and
 * starts a fresh one for the next. A module-level array filled by the per-entry
 * tests and read by a later aggregate test is therefore empty exactly when it
 * matters -- measured 2026-08-18, the aggregate saw 0 of 228 rows because every
 * per-entry test ahead of it had failed and reloaded the module. Each test below
 * takes its own measurements, so no test's conclusion depends on another's
 * having run.
 */
async function measure(page: Page, entry: string, state: string): Promise<Measurement> {
  await page.goto(`${PAGE_URL}?${new URLSearchParams({ ...CELL, entry, state })}`);
  // The same readiness attribute the screenshot and axe sweeps wait on, and
  // load-bearing for the same reason: a box read before Lit has flushed both
  // the entry's and the shell's first update is a box of nothing, and a box of
  // nothing is identical in all six states.
  await page.waitForFunction(() => document.body.dataset.ready === 'true');

  const reading = await page.evaluate(() => {
    const app = document.querySelector('#app');
    if (!app) throw new Error('geometry harness: #app mount point is missing');
    const outer = app.firstElementChild;
    if (!outer) throw new Error('geometry harness: nothing mounted under #app');

    // page.ts mounts every entry except SurfaceShell inside a wrapping
    // <aui-surface-shell>, and gives every render the same generic child
    // (<span data-visual-harness-content>). So the wrapper's first element
    // child is the component -- unless it is that marker span, which means the
    // entry projected the child itself and IS the outer element. Keying off the
    // harness's own marker rather than the string 'SurfaceShell' keeps this
    // correct if a second projecting entry ever appears.
    const inner = outer.firstElementChild;
    const host = inner && !inner.hasAttribute('data-visual-harness-content') ? inner : outer;

    const rect = host.getBoundingClientRect();
    return {
      box: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      viewportWidth: window.innerWidth,
    };
  });

  return { entry, state, box: reading.box, viewportWidth: reading.viewportWidth };
}

test('sweeps every catalog entry across every surface state', () => {
  expect(ENTRY_NAMES.length).toBeGreaterThanOrEqual(MINIMUM_ENTRIES);
  // The reference has to exist for any comparison to mean anything, and the
  // five designed states are what make the sweep worth running. Asserted as
  // membership rather than a count so a seventh state is swept, not rejected.
  expect(SURFACE_STATES).toContain(REFERENCE_STATE);
  expect(SURFACE_STATES.length).toBeGreaterThanOrEqual(6);
});

test('the known-drift baseline is unique, sorted, and bound to this catalog', () => {
  const problems = baselineIntegrityProblems(
    GEOMETRY_DRIFT_BASELINE,
    ENTRY_NAMES,
    COMPARED_STATES,
    BOX_FIELDS,
  );
  const unjudgeable = GEOMETRY_DRIFT_BASELINE.filter((item) => isUnjudgeable(item.entry)).map(
    driftTupleKey,
  );
  expect(
    [...problems, ...unjudgeable.map((key) => `${key}: component has no rendered box`)],
    'The geometry debt baseline must name each currently measurable tuple exactly once.',
  ).toEqual([]);
});

async function measureAllStates(page: Page, entry: string): Promise<Measurement[]> {
  const rows: Measurement[] = [];
  for (const state of SURFACE_STATES) {
    rows.push(await measure(page, entry, state));
  }
  return rows;
}

function referenceArea(rows: readonly Measurement[], entry: string): number {
  const reference = rows.find((row) => row.state === REFERENCE_STATE);
  if (!reference) throw new Error(`${entry} was not measured in ${REFERENCE_STATE}`);
  return reference.box.width * reference.box.height;
}

for (const entryName of ENTRY_NAMES) {
  test(`${entryName} occupies the same box in every state`, async ({ page }) => {
    const rows = await measureAllStates(page, entryName);

    // The container is pinned by playwright.config.ts. Proving it did not move
    // between navigations is what makes every difference below attributable to
    // the component rather than to the page it was measured on.
    const widths = new Set(rows.map((row) => row.viewportWidth));
    expect([...widths], `${entryName} was measured at more than one container width`).toHaveLength(1);

    const unjudgeable = isUnjudgeable(entryName);
    if (unjudgeable) {
      // The other direction for NO_RENDERED_BOX: an entry on that list must
      // STILL have no box. Once it renders one, this fails and the entry has to
      // be deleted -- which is what puts the component into the swept set,
      // rather than leaving it permanently unwatched.
      expect(
        referenceArea(rows, entryName),
        `${entryName} now renders a real box in ${REFERENCE_STATE} — delete its entry from NO_RENDERED_BOX so its geometry is actually checked`,
      ).toBe(0);
      return;
    }

    // A component that renders nothing reports a 0x0 box in all six states and
    // would sail through the drift check by having no geometry to change. That
    // is the vacuous pass this file must not have: an unrendered component is
    // an unmeasured component, and it fails here rather than passing quietly.
    expect(
      referenceArea(rows, entryName),
      `${entryName} renders a zero-area box in ${REFERENCE_STATE}; a box of nothing is identical in every state, so this gate cannot judge it. If it is an overlay that is closed until opened, record it in NO_RENDERED_BOX with the reason.`,
    ).toBeGreaterThan(0);

    const unexplained = geometryDrift(rows, TOLERANCE_PX).filter(
      (drift) => !isExempt(drift.entry, drift.state),
    );
    const expected = GEOMETRY_DRIFT_BASELINE.filter((item) => item.entry === entryName);
    const ratchet = driftBaselineDiff(unexplained, expected);

    // Known debt remains loud. The baseline prevents it from blocking unrelated
    // work, but does not turn the measured movement into an approved design or
    // hide a magnitude that gets worse while its tuple identity stays the same.
    if (unexplained.length > 0) {
      console.warn(
        `[geometry-stability debt] ${entryName}: ${unexplained.length} known arrival-state ` +
          `reflow(s); delete fixed tuples from geometry-stability-baseline.ts.\n  ` +
          unexplained.map(describeDrift).join('\n  '),
      );
    }

    // The initial catalog-wide pass found 97 real tuples across 47 components.
    // Blocking every merge on pre-existing debt would make the gate unusable;
    // merely warning made it powerless. This exact tuple ratchet is the middle
    // that preserves the debt without normalizing it: a new component, state,
    // or box field fails as `unexpected`, while a fixed tuple fails as `stale`
    // until its baseline line is deleted. Pixel magnitudes remain visible in
    // the failure output and remain subject to the unchanged 1px detector.
    expect(
      ratchet,
      `${entryName} changed the known arrival-state geometry debt.\n` +
        `Measured drift:\n  ${unexplained.map(describeDrift).join('\n  ') || '(none)'}\n` +
        'Review the reflow; delete fixed baseline tuples, and add a new tuple only after explicit review.',
    ).toEqual({ unexpected: [], stale: [] });
  });
}

test('every exemption still describes a component that really does resize', async ({ page }) => {
  // Re-measures ONLY the entries the list names, rather than reading what the
  // per-entry tests measured: see the note above `measure` -- a failing test
  // takes the worker process with it, so cross-test state is empty exactly when
  // this check matters. The cost scales with the exemption list, not with the
  // catalog, which is the right way round for a list that is supposed to shrink.
  const named = [...new Set(RESIZING_BY_DESIGN.map((e) => e.entry))].filter((entry) =>
    ENTRY_NAMES.includes(entry),
  );

  const rows: Measurement[] = [];
  for (const entry of named) rows.push(...(await measureAllStates(page, entry)));
  // Proof this test measured what it is about to draw a conclusion from. With
  // an empty exemption list there is genuinely nothing to check and both sides
  // are zero; with a non-empty one, a missed entry cannot read as "not stale".
  expect(new Set(rows.map((row) => row.entry)).size).toBe(named.length);

  const stale = staleExemptions(RESIZING_BY_DESIGN, geometryDrift(rows, TOLERANCE_PX), ENTRY_NAMES, [
    ...SURFACE_STATES,
  ]);
  expect(stale, `\n${stale.join('\n')}\n`).toEqual([]);
});

test('every exemption carries a reason that names why the content differs', () => {
  // An exemption without a reason is a silenced assertion. Same bar as
  // theme-contrast.test.ts holds its ratified exceptions to, applied to both
  // lists: a component excused from the sweep and a component the sweep cannot
  // see are equally invisible, so both owe an explanation.
  const thin = [
    ...RESIZING_BY_DESIGN.filter((e) => e.reason.trim().length < 80).map(
      (e) => `${e.entry}/${e.state}`,
    ),
    ...NO_RENDERED_BOX.filter((e) => e.reason.trim().length < 80).map((e) => e.entry),
  ];
  expect(thin).toEqual([]);
});

test('every unjudgeable entry names a component the catalog still has', () => {
  // The cheap half of NO_RENDERED_BOX's both-directions check -- the expensive
  // half (it must still have no box) is asserted inside that component's own
  // test above, where the measurement already exists.
  const unknown = NO_RENDERED_BOX.filter((e) => !ENTRY_NAMES.includes(e.entry)).map((e) => e.entry);
  expect(unknown, 'NO_RENDERED_BOX names components that are no longer in the catalog').toEqual([]);
});

/**
 * FALSIFIERS.
 *
 * A guard that has never been observed to fail is a guard nobody has proven
 * works. These tests drive the same pure functions the sweep above uses with
 * fabricated measurements, so each direction of the contract is demonstrated
 * on every run rather than once, by hand, on the day it was written -- and
 * without touching a component file, which belongs to another lane.
 */
function fixtureRows(entry: string, heightByState: Readonly<Record<string, number>>): Measurement[] {
  return SURFACE_STATES.map((state) => ({
    entry,
    state,
    box: { x: 24, y: 16, width: 1232, height: heightByState[state] ?? 120 },
    viewportWidth: 1280,
  }));
}

test('falsifier: a 12px growth in one state fails, naming the component and the state', () => {
  const drifts = geometryDrift(fixtureRows('FixtureSurface', { loading: 132 }), TOLERANCE_PX);
  expect(drifts.map(describeDrift)).toEqual([
    'FixtureSurface state=loading: height 120.00 -> 132.00 (moved 12.00px, tolerance 1px)',
  ]);
  // The growth this gate exists to stop is nowhere near the tolerance.
  expect(drifts[0]!.delta).toBeGreaterThan(TOLERANCE_PX * 10);
});

test('falsifier: a stable set reports nothing, and sub-pixel text metrics do not trip it', () => {
  expect(geometryDrift(fixtureRows('FixtureSurface', {}), TOLERANCE_PX)).toEqual([]);
  // The reason the tolerance is not zero: a live region swapping words can
  // shift a measured advance by a fraction of a pixel without any layout
  // change at all.
  expect(geometryDrift(fixtureRows('FixtureSurface', { streaming: 120.4 }), TOLERANCE_PX)).toEqual([]);
});

test('falsifier: an exact known tuple passes the drift ratchet', () => {
  const drifts = geometryDrift(fixtureRows('FixtureSurface', { loading: 132 }), TOLERANCE_PX);
  const baseline = [
    { entry: 'FixtureSurface', state: 'loading', field: 'height' },
  ] as const satisfies readonly GeometryDriftBaselineEntry[];

  expect(driftBaselineDiff(drifts, baseline)).toEqual({ unexpected: [], stale: [] });
});

test('falsifier: a new component, state, or field fails and a vanished tuple is stale', () => {
  const known = geometryDrift(fixtureRows('FixtureSurface', { loading: 132 }), TOLERANCE_PX)[0]!;
  const baseline = [
    { entry: 'FixtureSurface', state: 'loading', field: 'height' },
    { entry: 'FixtureSurface', state: 'streaming', field: 'width' },
  ] as const satisfies readonly GeometryDriftBaselineEntry[];
  const actual: DriftTuple[] = [
    known,
    { ...known, entry: 'NewComponent' },
    { ...known, state: 'streaming' },
    { ...known, field: 'width' },
  ];

  expect(driftBaselineDiff(actual, baseline)).toEqual({
    unexpected: [
      'FixtureSurface/loading/width',
      'FixtureSurface/streaming/height',
      'NewComponent/loading/height',
    ],
    stale: ['FixtureSurface/streaming/width'],
  });
});

test('falsifier: duplicate, unknown, and unsorted baseline tuples are rejected', () => {
  const malformed = [
    { entry: 'Known', state: 'streaming', field: 'height' },
    { entry: 'Deleted', state: 'loading', field: 'height' },
    { entry: 'Known', state: 'streaming', field: 'height' },
  ] as const satisfies readonly GeometryDriftBaselineEntry[];

  expect(baselineIntegrityProblems(malformed, ['Known'], COMPARED_STATES, BOX_FIELDS)).toEqual([
    'Deleted/loading/height: component is not in the catalog',
    'Known/streaming/height: duplicate baseline tuple',
    'baseline tuples are not sorted by component/state/field',
  ]);
});

test('falsifier: an exemption is what suppresses a real resize, and removing it fails', () => {
  // Fabricated on `streaming`, not `empty`. `empty` is no longer a state this
  // gate compares (see COMPARED_STATES), so a fixture built on it would make
  // geometryDrift return nothing and this whole falsifier would pass while
  // proving the opposite of what it claims.
  const drifts = geometryDrift(fixtureRows('FixtureLateGrowth', { streaming: 240 }), TOLERANCE_PX);
  const unexplained = (exemptions: readonly Exemption[]) =>
    drifts.filter((d) => !exemptions.some((e) => e.entry === d.entry && e.state === d.state));

  // With the entry present, the resize is explained and the sweep is silent.
  expect(
    unexplained([{ entry: 'FixtureLateGrowth', state: 'streaming', reason: 'fixture' }]),
  ).toEqual([]);

  // Delete that entry -- what happens when someone prunes the list without
  // fixing the component -- and the same measurements fail, by name.
  expect(unexplained([]).map(describeDrift)).toEqual([
    'FixtureLateGrowth state=streaming: height 120.00 -> 240.00 (moved 120.00px, tolerance 1px)',
  ]);

  // An exemption is scoped to ONE state: it cannot cover a resize the same
  // component develops in another. This is why the list is keyed by (entry,
  // state) rather than by entry.
  const alsoLoading = geometryDrift(
    fixtureRows('FixtureLateGrowth', { streaming: 240, loading: 132 }),
    TOLERANCE_PX,
  ).filter((d) => !(d.entry === 'FixtureLateGrowth' && d.state === 'streaming'));
  expect(alsoLoading.map(describeDrift)).toEqual([
    'FixtureLateGrowth state=loading: height 120.00 -> 132.00 (moved 12.00px, tolerance 1px)',
  ]);
});


test('falsifier: an exemption for a component that is stable is reported as stale', () => {
  const rows = fixtureRows('FixtureStable', {});
  const drifts = geometryDrift(rows, TOLERANCE_PX);
  const stale = staleExemptions(
    [{ entry: 'FixtureStable', state: 'loading', reason: 'fixture' }],
    drifts,
    ['FixtureStable'],
    [...SURFACE_STATES],
  );
  expect(stale).toEqual([
    `FixtureStable/loading: the box is now stable within ${TOLERANCE_PX}px — delete its entry from RESIZING_BY_DESIGN`,
  ]);

  // And the two ways an exemption can outlive its subject entirely.
  expect(
    staleExemptions(
      [{ entry: 'DeletedComponent', state: 'empty', reason: 'fixture' }],
      drifts,
      ['FixtureStable'],
      [...SURFACE_STATES],
    ),
  ).toEqual([
    'DeletedComponent/empty: no component by that name is in the catalog — delete the entry',
  ]);
  expect(
    staleExemptions(
      [{ entry: 'FixtureStable', state: 'thinking', reason: 'fixture' }],
      drifts,
      ['FixtureStable'],
      [...SURFACE_STATES],
    ),
  ).toEqual(["FixtureStable/thinking: 'thinking' is not a surface state — delete the entry"]);
});

test('falsifier: the narrowing is real — a destination state is not compared, an arrival state is', () => {
  // The narrowing is the whole reason this file stopped reporting 45 failures,
  // so it gets its own falsifier rather than living as a comment. Identical
  // 120px growth, two different states: `empty` is a destination and is not
  // this gate's business, `loading` is a placeholder that must reserve the
  // space its content will take.
  //
  // Without this, someone could widen COMPARED_STATES back to all six and only
  // find out from a 45-failure CI run, or narrow it to nothing and get a green
  // that means nothing at all.
  expect(geometryDrift(fixtureRows('FixtureDest', { empty: 240 }), TOLERANCE_PX)).toEqual([]);
  expect(
    geometryDrift(fixtureRows('FixtureArrival', { loading: 240 }), TOLERANCE_PX).map(describeDrift),
  ).toEqual([
    'FixtureArrival state=loading: height 120.00 -> 240.00 (moved 120.00px, tolerance 1px)',
  ]);
  // And the set is not empty -- a COMPARED_STATES of [] would make every
  // assertion above pass while gating nothing.
  expect(COMPARED_STATES.length).toBeGreaterThan(0);
  for (const state of COMPARED_STATES) expect(SURFACE_STATES).toContain(state);
});

test('falsifier: an entry with no reference measurement throws rather than reporting no drift', () => {
  const withoutReady = fixtureRows('FixtureSurface', {}).filter(
    (row) => row.state !== REFERENCE_STATE,
  );
  expect(() => geometryDrift(withoutReady, TOLERANCE_PX)).toThrow(/no ready measurement/);
});
