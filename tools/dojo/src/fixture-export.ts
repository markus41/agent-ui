/**
 * Fixture export (audit C item 7).
 *
 * A share link reproduces a state for a person with a browser. A fixture file
 * reproduces it for a test, and that is what a bug report actually needs. This
 * module writes the COMBINATION the audit asks for — component + props + stage
 * + the active tab's payload — in the shape the scenario corpus already uses,
 * so an exported file can be dropped into `fixtures/` and an index row pasted
 * into the published index with nothing rewritten in between.
 *
 * ### Two blocks, deliberately
 *
 * `fixture` is corpus-shaped: `$comment` provenance (the field
 * `fixtures/mcp-apps/style-variable-keys.json` established), `name`,
 * `description`, the payload under the key that protocol's fixtures use, and
 * the terminal state captured from the REAL store or runtime rather than
 * hand-written. `indexEntry` is one row in the published index's own shape,
 * built from `SCENARIO_FIELDS` so a field rename moves both at once.
 *
 * The dojo's own reproduction data (stage, simulation, selected component and
 * props) sits under a single `dojo` key. It is namespaced rather than merged
 * because the corpus is another lane's contract: a fixture that grew top-level
 * keys from a playground would make that contract this file's business.
 *
 * ### Deterministic by parameter
 *
 * `capturedAt` is an argument, not a `Date.now()` call, so the same state
 * exports byte-identically twice and a test can assert over the whole file.
 */
import {
  SCENARIO_FIELDS,
  type DojoScenario,
  type ScenarioCategory,
} from './scenario-source.js';
import type { SimulationSettings } from './simulation.js';
import type { StageSettings } from './stage.js';

/** The key each protocol's fixture files carry their payload under. */
export const PAYLOAD_KEY: Readonly<Record<ScenarioCategory, string>> = Object.freeze({
  'ag-ui': 'events',
  a2ui: 'messages',
  'mcp-apps': 'resource',
});

export type FixtureExportInput = {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly category: ScenarioCategory;
  readonly payload: unknown;
  /** Captured from the real store/runtime after the payload was applied. */
  readonly terminalState: unknown;
  readonly expectsFailure: boolean;
  readonly stage: StageSettings;
  readonly simulation: SimulationSettings;
  /** The catalog entry on screen, when one is selected. */
  readonly component?: { readonly tagName: string; readonly props: Readonly<Record<string, unknown>> };
  readonly capturedAt: string;
  /** The dojo build's own version, so a fixture names the surface that produced it. */
  readonly producedBy: string;
};

export type FixtureExport = {
  readonly fixture: Record<string, unknown>;
  readonly indexEntry: Record<string, unknown>;
};

const PROVENANCE =
  'Exported from the workbench dojo (tools/dojo). The payload below is what was applied, and ' +
  '"expected" is the terminal state the real store or runtime produced from it -- captured, not ' +
  'hand-written. The "dojo" block reproduces the surrounding stage and simulation so the exact ' +
  'state can be re-opened rather than approximated. Field names in "indexEntry" come from ' +
  'tools/dojo/src/scenario-source.ts, which is the one place the published index shape is stated.';

/** Builds the two documents for one captured state. */
export function buildFixtureExport(input: FixtureExportInput): FixtureExport {
  const file = fixtureFileName(input.id, input.category);
  const fixture: Record<string, unknown> = {
    $comment: `${PROVENANCE} Produced by ${input.producedBy} at ${input.capturedAt}.`,
    name: input.id,
    description: input.description === '' ? input.label : input.description,
    [PAYLOAD_KEY[input.category]]: input.payload,
    expected: input.terminalState,
    dojo: {
      stage: input.stage,
      simulation: input.simulation,
      ...(input.component === undefined ? {} : { component: input.component }),
    },
  };
  const indexEntry: Record<string, unknown> = {
    [SCENARIO_FIELDS.id]: input.id,
    [SCENARIO_FIELDS.label]: input.label,
    [SCENARIO_FIELDS.description]: input.description === '' ? input.label : input.description,
    [SCENARIO_FIELDS.category]: input.category,
    [SCENARIO_FIELDS.files]: [file],
    [SCENARIO_FIELDS.expectedTerminalState]: input.terminalState,
    [SCENARIO_FIELDS.expectsFailure]: input.expectsFailure,
  };
  return { fixture, indexEntry };
}

/** Where the exported fixture is meant to land, as a repo-relative path. */
export function fixtureFileName(id: string, category: ScenarioCategory): string {
  const safe = id
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `fixtures/${category}/${safe === '' ? 'scenario' : safe}.json`;
}

/** The single downloadable document: the fixture, with its index row beside it. */
export function serializeFixtureExport(value: FixtureExport): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** Everything an exported state needs from an already-published scenario. */
export function fromScenario(
  scenario: DojoScenario,
): Pick<FixtureExportInput, 'id' | 'label' | 'description' | 'category' | 'expectsFailure'> {
  return {
    id: scenario.id,
    label: scenario.label,
    description: scenario.description,
    category: scenario.category,
    expectsFailure: scenario.expectsFailure,
  };
}
