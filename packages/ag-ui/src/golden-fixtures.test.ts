import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createAgentRunViewModel,
  recordAgUiTransportFailure,
  reduceAgUiEvents,
  type AgentRunViewModel,
} from './reducer.js';
import { selectApprovalPhase, selectPendingApprovals } from './selectors.js';

interface ScenarioIndex {
  readonly scenarios: readonly {
    readonly id: string;
    readonly protocol: string;
    readonly files: readonly string[];
    readonly terminalState: {
      readonly status?: string;
      readonly toolCallStatuses?: readonly string[];
      readonly validationIssueCount?: number;
      readonly interruptCount?: number;
    };
  }[];
}

/**
 * Golden replay: every stream in `fixtures/ag-ui/` is folded and compared with
 * the snapshot recorded beside it. The directory is the manifest — a new
 * fixture file is covered the moment it lands, with no registration step — and
 * `pnpm snapshot:ag-ui` regenerates the expectations so a reducer change
 * arrives as a reviewed diff.
 */

const FIXTURE_DIR = join(import.meta.dirname, '../../../fixtures/ag-ui');
const SCENARIOS_PATH = join(import.meta.dirname, '../../../fixtures/scenarios.json');

/** Streams this package must never stop covering, whatever else the directory grows. */
const REQUIRED_FIXTURES = [
  'approval-snapshot-then-delta',
  'approval-delta-rejected',
  'state-delta-out-of-order',
  'thinking-stream',
  'reasoning-stream',
  // Wave-1 scenario corpus added by L5 (2026-09-02-agent-workbench-lanes.md):
  'token-streaming-interrupted',
  'tool-call-success',
  'tool-call-timeout',
  'tool-call-retry',
  'tool-call-cancel',
  'tool-call-malformed-arguments',
  'approval-required-interrupt',
  'clarification-interrupt',
  'shared-state-patch',
  'shared-state-conflict',
  'mcp-app-permission-denied',
  'mcp-app-iframe-failure',
  // #182 transport-failure terminal-state coverage:
  'transport-failure-while-interrupted',
  // #182/#191: the two pre-run edges, one per call site into the same guard.
  'transport-failure-before-run-started',
  'transport-abort-before-run-started',
] as const;

interface GoldenFixture {
  readonly name: string;
  readonly description: string;
  readonly events: readonly unknown[];
  /**
   * An out-of-band transport termination applied AFTER the event fold, via
   * `recordAgUiTransportFailure` — not an AG-UI event, so it cannot be
   * expressed as an entry in `events`. Lets a fixture cover what the
   * transport-neutral controller does when its source throws or is aborted,
   * including the zero-event "before RUN_STARTED" case.
   */
  readonly transportFailure?: { readonly message: string; readonly code?: string };
  readonly twin?: string;
  readonly selectors?: {
    readonly approvalPhase?: Readonly<Record<string, string>>;
    readonly pendingApprovals?: readonly { readonly toolCallId: string; readonly toolName?: string }[];
  };
  readonly expected: unknown;
}

function fixtureFiles(): readonly string[] {
  return readdirSync(FIXTURE_DIR)
    .filter((entry) => entry.endsWith('.json'))
    .sort();
}

function load(file: string): GoldenFixture {
  return JSON.parse(readFileSync(join(FIXTURE_DIR, file), 'utf8')) as GoldenFixture;
}

function replay(fixture: GoldenFixture): AgentRunViewModel {
  const folded = reduceAgUiEvents(createAgentRunViewModel(), fixture.events);
  if (fixture.transportFailure === undefined) return folded;
  return recordAgUiTransportFailure(folded, fixture.transportFailure.message, fixture.transportFailure.code);
}

/** Key-order-independent JSON text; `undefined` fields drop out on both sides alike. */
function canonical(value: unknown): string {
  const sort = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(sort);
    if (typeof input !== 'object' || input === null) return input;
    return Object.fromEntries(
      Object.entries(input as Record<string, unknown>)
        .filter(([, entry]) => entry !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, sort(entry)]),
    );
  };
  return JSON.stringify(sort(value));
}

/** The comparison the replay gate makes, as a value a red-proof case can assert on. */
function matchesGolden(fixture: GoldenFixture): boolean {
  const snapshot = replay(fixture);
  if (canonical(snapshot) !== canonical(fixture.expected)) return false;
  for (const [toolCallId, phase] of Object.entries(fixture.selectors?.approvalPhase ?? {})) {
    if (selectApprovalPhase(snapshot, toolCallId) !== phase) return false;
  }
  const pending = fixture.selectors?.pendingApprovals;
  if (pending !== undefined && canonical(selectPendingApprovals(snapshot)) !== canonical(pending)) {
    return false;
  }
  return true;
}

const files = fixtureFiles();

describe('AG-UI golden fixtures', () => {
  it('covers every required stream and nothing is left unreplayed', () => {
    expect(files.length).toBeGreaterThanOrEqual(REQUIRED_FIXTURES.length);
    expect(files).toEqual(expect.arrayContaining(REQUIRED_FIXTURES.map((name) => `${name}.json`)));
  });

  it.each(files)('%s replays to its recorded snapshot', (file) => {
    const fixture = load(file);
    expect(fixture.name).toBe(file.replace(/\.json$/u, ''));
    expect(fixture.description.length).toBeGreaterThan(0);
    // A transportFailure-only fixture (the "before RUN_STARTED" case) has no
    // events of its own; it still asserts something by carrying that field.
    expect(fixture.events.length > 0 || fixture.transportFailure !== undefined).toBe(true);
    expect(replay(fixture)).toEqual(fixture.expected);
  });

  it.each(files)('%s meets its recorded selector expectations', (file) => {
    const fixture = load(file);
    const snapshot = replay(fixture);
    for (const [toolCallId, phase] of Object.entries(fixture.selectors?.approvalPhase ?? {})) {
      expect(selectApprovalPhase(snapshot, toolCallId)).toBe(phase);
    }
    if (fixture.selectors?.pendingApprovals !== undefined) {
      expect(selectPendingApprovals(snapshot)).toEqual(fixture.selectors.pendingApprovals);
    }
  });

  it('reduces each twinned pair to the same snapshot apart from the shim counter', () => {
    const twinned = files.map(load).filter((fixture) => fixture.twin !== undefined);
    expect(twinned.length).toBeGreaterThan(0);
    for (const fixture of twinned) {
      const twin = load(`${fixture.twin!}.json`);
      expect(twin.twin).toBe(fixture.name);
      expect({ ...replay(fixture), shimmedThinkingEventCount: 0 }).toEqual({
        ...replay(twin),
        shimmedThinkingEventCount: 0,
      });
    }
  });

  /**
   * Red proof: the gate above is only worth its runtime if a wrong expectation
   * fails it. Each case plants one violation in a real fixture and asserts the
   * comparison rejects it, while the unplanted fixture still passes.
   */
  it.each([
    [
      'drifted snapshot expectation',
      (fixture: GoldenFixture): GoldenFixture => ({
        ...fixture,
        expected: { ...(fixture.expected as object), status: 'error' },
      }),
    ],
    [
      'wrong approval phase',
      (fixture: GoldenFixture): GoldenFixture => ({
        ...fixture,
        selectors: { ...fixture.selectors, approvalPhase: { 'call-1': 'rejected' } },
      }),
    ],
    [
      'stale pending-approval list',
      (fixture: GoldenFixture): GoldenFixture => ({
        ...fixture,
        selectors: { ...fixture.selectors, pendingApprovals: [{ toolCallId: 'call-1' }] },
      }),
    ],
    [
      'dropped approving delta',
      (fixture: GoldenFixture): GoldenFixture => ({
        ...fixture,
        events: fixture.events.filter(
          (event) => (event as { type?: string }).type !== 'STATE_DELTA',
        ),
      }),
    ],
  ])('rejects a planted violation: %s', (_label, plant) => {
    const fixture = load('approval-snapshot-then-delta.json');
    expect(matchesGolden(fixture)).toBe(true);
    expect(matchesGolden(plant(fixture))).toBe(false);
  });
});

function loadScenarioIndex(): ScenarioIndex {
  return JSON.parse(readFileSync(SCENARIOS_PATH, 'utf8')) as ScenarioIndex;
}

/**
 * fixtures/scenarios.json's `terminalState` is a summary DERIVED from each
 * fixture's own `expected` snapshot, not a second source of truth. This
 * confirms the summary actually matches what the real reducer produces, so
 * the index cannot silently drift from the fixtures it claims to describe.
 */
describe('fixtures/scenarios.json (ag-ui half)', () => {
  const index = loadScenarioIndex();
  const agUiScenarios = index.scenarios.filter((scenario) => scenario.protocol === 'ag-ui');

  it("names at least one scenario and every one of this package's required fixtures", () => {
    expect(agUiScenarios.length).toBeGreaterThan(0);
    const indexedFiles = new Set(agUiScenarios.flatMap((scenario) => scenario.files));
    for (const name of REQUIRED_FIXTURES) {
      expect(indexedFiles.has(`fixtures/ag-ui/${name}.json`)).toBe(true);
    }
  });

  it.each(agUiScenarios.map((scenario) => [scenario.id, scenario] as const))(
    '%s: terminalState matches the real replay',
    (_id, scenario) => {
      expect(scenario.files.length).toBeGreaterThan(0);
      for (const relativeFile of scenario.files) {
        const file = relativeFile.replace(/^fixtures\/ag-ui\//u, '');
        expect(files).toContain(file);
        const fixture = load(file);
        const snapshot = replay(fixture);
        if (scenario.terminalState.status !== undefined) {
          expect(snapshot.status).toBe(scenario.terminalState.status);
        }
        if (scenario.terminalState.toolCallStatuses !== undefined) {
          expect(snapshot.toolCalls.map((toolCall) => toolCall.status)).toEqual(
            scenario.terminalState.toolCallStatuses,
          );
        }
        if (scenario.terminalState.validationIssueCount !== undefined) {
          expect(snapshot.validationIssues.length).toBe(scenario.terminalState.validationIssueCount);
        }
        if (scenario.terminalState.interruptCount !== undefined) {
          expect(snapshot.interrupts.length).toBe(scenario.terminalState.interruptCount);
        }
      }
    },
  );

  /**
   * Red proof: an index entry that drifts from its fixture must fail this
   * gate, not pass it silently.
   */
  it('rejects a planted violation: terminalState.status drifted from the real replay', () => {
    const scenario = agUiScenarios.find((entry) => entry.id === 'tool-call-success');
    expect(scenario).toBeDefined();
    const fixture = load('tool-call-success.json');
    const snapshot = replay(fixture);
    expect(snapshot.status).toBe(scenario!.terminalState.status);
    const planted = { ...scenario!, terminalState: { ...scenario!.terminalState, status: 'error' } };
    expect(snapshot.status).not.toBe(planted.terminalState.status);
  });
});
