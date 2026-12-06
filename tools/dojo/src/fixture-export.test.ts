import { describe, expect, it } from 'vitest';
import { SCENARIO_FIELDS, readScenarioIndex } from './scenario-source.js';
import {
  buildFixtureExport,
  fixtureFileName,
  serializeFixtureExport,
  type FixtureExportInput,
} from './fixture-export.js';
import { DEFAULT_SIMULATION } from './simulation.js';
import { DEFAULT_STAGE } from './stage.js';
import { decodeShareState, encodeShareState, shareFragment } from './share.js';

/**
 * Audit C item 7: export the COMBINATION — component + props + stage + the
 * active tab's payload — as one fixture, so a bug report links to an exact
 * reproducible state rather than to a description of one.
 *
 * The load-bearing property is the round trip: what this exports must be
 * readable by the same module that reads the published index, or "paste this
 * row into scenarios.json" is advice that does not work.
 *
 * Proven red first (transcript in the PR): renaming `SCENARIO_FIELDS.expectsFailure`
 * to `failureExpected` fails "the exported index row is readable by the index
 * reader" — which is the whole point of both living in `scenario-source.ts`.
 */

const INPUT: FixtureExportInput = {
  id: 'refund-with-approval',
  label: 'Refund with approval',
  description: 'The run pauses for consent and then completes.',
  category: 'ag-ui',
  payload: [{ type: 'RUN_STARTED', threadId: 't', runId: 'r' }],
  terminalState: { status: 'completed', toolCallStatuses: ['complete'] },
  expectsFailure: false,
  stage: DEFAULT_STAGE,
  simulation: DEFAULT_SIMULATION,
  component: { tagName: 'aui-tool-call-card', props: { toolName: 'issue_refund' } },
  capturedAt: '2026-09-03T12:00:00.000Z',
  producedBy: 'tools/dojo@0.6.0',
};

describe('an exported fixture is corpus-shaped', () => {
  it('carries the provenance field the corpus already uses', () => {
    const { fixture } = buildFixtureExport(INPUT);
    expect(typeof fixture['$comment']).toBe('string');
    expect(String(fixture['$comment'])).toContain('tools/dojo@0.6.0');
    expect(String(fixture['$comment'])).toContain('2026-09-03T12:00:00.000Z');
  });

  it('puts the payload under the key that protocol’s fixtures use', () => {
    expect(buildFixtureExport(INPUT).fixture['events']).toEqual(INPUT.payload);
    expect(buildFixtureExport({ ...INPUT, category: 'a2ui' }).fixture['messages']).toEqual(INPUT.payload);
    expect(buildFixtureExport({ ...INPUT, category: 'mcp-apps' }).fixture['resource']).toEqual(INPUT.payload);
  });

  it('keeps the dojo’s own reproduction data namespaced, not merged into the corpus shape', () => {
    const { fixture } = buildFixtureExport(INPUT);
    expect(fixture['dojo']).toEqual({
      stage: DEFAULT_STAGE,
      simulation: DEFAULT_SIMULATION,
      component: INPUT.component,
    });
    expect(fixture['stage']).toBeUndefined();
    expect(fixture['simulation']).toBeUndefined();
  });

  it('carries the terminal state that was captured, unmodified', () => {
    expect(buildFixtureExport(INPUT).fixture['expected']).toEqual(INPUT.terminalState);
  });
});

describe('the exported index row is readable by the index reader', () => {
  it('round-trips through readScenarioIndex with no alias', () => {
    const { indexEntry } = buildFixtureExport(INPUT);
    const index = readScenarioIndex({ scenarios: [indexEntry] });
    expect(index.kind).toBe('published');
    if (index.kind !== 'published') return;
    expect(index.compatibilityAliases).toEqual([]);
    expect(index.scenarios[0]?.id).toBe(INPUT.id);
    expect(index.scenarios[0]?.category).toBe('ag-ui');
    expect(index.scenarios[0]?.files).toEqual(['fixtures/ag-ui/refund-with-approval.json']);
  });

  it('uses the agreed field names, spelled out', () => {
    const { indexEntry } = buildFixtureExport(INPUT);
    // The LITERAL names, not `Object.values(SCENARIO_FIELDS)`. Written after the
    // red-first pass showed the derived comparison stayed green through a
    // rename: producer and reader both read the same constant, so they move
    // together and the round trip keeps passing while the published contract
    // silently changes. The agreed shape belongs to another lane, so this test
    // has to state it independently or it is not testing anything.
    expect(Object.keys(indexEntry).sort()).toEqual([
      'category',
      'description',
      'expectedTerminalState',
      'expectsFailure',
      'files',
      'id',
      'label',
    ]);
  });

  it('keeps those names in the one module that states them', () => {
    expect(Object.values(SCENARIO_FIELDS).sort()).toEqual(
      Object.keys(buildFixtureExport(INPUT).indexEntry).sort(),
    );
  });

  it('names a file inside the permitted roots', () => {
    expect(fixtureFileName('Tool call: timeout!', 'ag-ui')).toBe('fixtures/ag-ui/tool-call-timeout.json');
    expect(fixtureFileName('', 'a2ui')).toBe('fixtures/a2ui/scenario.json');
  });
});

describe('the same state exports byte-identically twice', () => {
  it('has no clock of its own', () => {
    expect(serializeFixtureExport(buildFixtureExport(INPUT))).toBe(
      serializeFixtureExport(buildFixtureExport(INPUT)),
    );
  });
});

describe('share links carry the combination too', () => {
  it('round-trips a stage, a simulation and a payload', () => {
    const state = {
      tab: 'a2ui',
      stage: { ...DEFAULT_STAGE, locale: 'ar-EG' },
      simulation: { hold: 'streaming', delayMs: 400 },
      payload: '{"version":"v1.0"}',
    } as const;
    expect(decodeShareState(encodeShareState(state))).toEqual(state);
  });

  it('survives non-ASCII, which base64 of raw charCodes would not', () => {
    const state = { tab: 'a2ui', stage: {}, simulation: {}, payload: 'مرحبا — ok' };
    expect(decodeShareState(encodeShareState(state))?.payload).toBe('مرحبا — ok');
  });

  it('refuses a payload too large to be a link, with a reason a person can act on', () => {
    const result = shareFragment({
      tab: 'a2ui',
      stage: {},
      simulation: {},
      payload: 'x'.repeat(80_000),
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toContain('Export it as a fixture file instead');
  });

  it('returns null for a fragment it cannot read, rather than throwing', () => {
    expect(decodeShareState('not-base64-$$$')).toBeNull();
  });
});
