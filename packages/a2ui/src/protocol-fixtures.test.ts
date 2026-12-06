import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseA2UIMessage, type A2UIProtocolVersion } from './protocol.js';

/**
 * Golden replay for the parse-boundary half of the A2UI fixture corpus:
 * every payload in `fixtures/a2ui/` tagged `layer: "parse"` is parsed
 * message-by-message through the real `parseA2UIMessage` (protocol.ts:317)
 * and compared against the recorded result. The directory is the manifest —
 * a new fixture file is covered the moment it lands, with no registration
 * step — mirroring `packages/ag-ui/src/golden-fixtures.test.ts`.
 *
 * Unlike that file's AG-UI corpus, a parse-layer A2UI fixture is not folded
 * through a reducer: each message is an independent parse, so `expected` is
 * one `A2UIProtocolParseResult` per message rather than one final view
 * model. This file's scope is the protocol boundary (protocol.ts), not the
 * runtime tree in runtime.ts — `tools/protocol-acceptance/a2ui-golden-fixtures.test.ts`
 * replays the corpus's other fixtures (tagged `layer: "runtime"`) against
 * `createA2UIRuntime` instead. Both harnesses `readdirSync` the same
 * directory and filter to their own `layer`, so neither tries to replay the
 * other's fixtures at the wrong boundary.
 */

const FIXTURE_DIR = join(import.meta.dirname, '../../../fixtures/a2ui');
const SCENARIOS_PATH = join(import.meta.dirname, '../../../fixtures/scenarios.json');
const LAYER = 'parse';

/** Payloads this package must never stop covering: one known-good, one known-bad. */
const REQUIRED_FIXTURES = ['create-surface-with-data', 'rejected-malformed-payload'] as const;

interface A2UIFixture {
  readonly name: string;
  readonly layer: 'runtime' | 'parse';
  readonly description: string;
  readonly messages: readonly unknown[];
  readonly acceptedVersions?: readonly A2UIProtocolVersion[];
  readonly expected: readonly unknown[];
}

function fixtureFiles(): readonly string[] {
  return readdirSync(FIXTURE_DIR)
    .filter((entry) => entry.endsWith('.json'))
    .filter((entry) => (JSON.parse(readFileSync(join(FIXTURE_DIR, entry), 'utf8')) as A2UIFixture).layer === LAYER)
    .sort();
}

function load(file: string): A2UIFixture {
  return JSON.parse(readFileSync(join(FIXTURE_DIR, file), 'utf8')) as A2UIFixture;
}

function replay(fixture: A2UIFixture): unknown[] {
  return fixture.messages.map((message) =>
    fixture.acceptedVersions === undefined
      ? parseA2UIMessage(message)
      : parseA2UIMessage(message, fixture.acceptedVersions),
  );
}

const files = fixtureFiles();

describe('A2UI protocol fixtures', () => {
  it('covers every required payload and nothing is left unreplayed', () => {
    expect(files.length).toBeGreaterThanOrEqual(REQUIRED_FIXTURES.length);
    expect(files).toEqual(expect.arrayContaining(REQUIRED_FIXTURES.map((name) => `${name}.json`)));
  });

  it('carries at least one accepted payload and one rejected payload', () => {
    const fixtures = files.map(load);
    const allResults = fixtures.flatMap(replay) as { readonly success: boolean }[];
    expect(allResults.some((result) => result.success)).toBe(true);
    expect(allResults.some((result) => !result.success)).toBe(true);
  });

  it.each(files)('%s replays to its recorded parse results', (file) => {
    const fixture = load(file);
    expect(fixture.name).toBe(file.replace(/\.json$/u, ''));
    expect(fixture.description.length).toBeGreaterThan(0);
    expect(fixture.messages.length).toBeGreaterThan(0);
    expect(fixture.expected.length).toBe(fixture.messages.length);
    expect(replay(fixture)).toEqual(fixture.expected);
  });

  /**
   * Red proof: the gate above is only worth its runtime if a wrong expectation
   * fails it. Each case plants one violation in a real fixture and asserts the
   * comparison rejects it, while an unrelated payload's own replay still
   * passes untouched.
   */
  it.each([
    [
      'flipped success/failure',
      (fixture: A2UIFixture): A2UIFixture => ({
        ...fixture,
        expected: fixture.expected.map((result) => ({
          ...(result as Record<string, unknown>),
          success: !(result as { success: boolean }).success,
        })),
      }),
    ],
    [
      'wrong surface id recorded',
      (fixture: A2UIFixture): A2UIFixture => ({
        ...fixture,
        expected: fixture.expected.map((result) =>
          (result as { success: boolean }).success
            ? {
                ...(result as Record<string, unknown>),
                operation: { ...(result as { operation: Record<string, unknown> }).operation, surfaceId: 'wrong-surface' },
              }
            : result,
        ),
      }),
    ],
    [
      'dropped a message from the payload without updating its expectations',
      (fixture: A2UIFixture): A2UIFixture => ({
        ...fixture,
        messages: fixture.messages.slice(1),
      }),
    ],
  ])('rejects a planted violation: %s', (_label, plant) => {
    const fixture = load('create-surface-with-data.json');
    expect(replay(fixture)).toEqual(fixture.expected);
    const planted = plant(fixture);
    // A no-op plant (e.g. slicing an already-short array to the same length)
    // would make this assertion vacuous, so guard that the plant actually changed something.
    expect(planted).not.toEqual(fixture);
    expect(replay(planted)).not.toEqual(planted.expected);
  });
});

interface ScenarioIndex {
  readonly scenarios: readonly {
    readonly id: string;
    readonly protocol: string;
    readonly layer?: string;
    readonly files: readonly string[];
    readonly terminalState: {
      readonly messageResults?: readonly string[];
    };
  }[];
}

function loadScenarioIndex(): ScenarioIndex {
  return JSON.parse(readFileSync(SCENARIOS_PATH, 'utf8')) as ScenarioIndex;
}

/**
 * fixtures/scenarios.json's `terminalState.messageResults` is a summary
 * DERIVED from each fixture's own `expected` parse results, not a second
 * source of truth. This confirms the summary matches what the real
 * `parseA2UIMessage` produces, so the index cannot silently drift.
 */
describe('fixtures/scenarios.json (a2ui parse layer)', () => {
  const index = loadScenarioIndex();
  const parseScenarios = index.scenarios.filter(
    (scenario) => scenario.protocol === 'a2ui' && scenario.layer === 'parse',
  );

  it("names at least one scenario and every one of this package's required fixtures", () => {
    expect(parseScenarios.length).toBeGreaterThan(0);
    const indexedFiles = new Set(parseScenarios.flatMap((scenario) => scenario.files));
    for (const name of REQUIRED_FIXTURES) {
      expect(indexedFiles.has(`fixtures/a2ui/${name}.json`)).toBe(true);
    }
  });

  it.each(parseScenarios.map((scenario) => [scenario.id, scenario] as const))(
    '%s: terminalState matches the real replay',
    (_id, scenario) => {
      expect(scenario.files.length).toBeGreaterThan(0);
      for (const relativeFile of scenario.files) {
        const file = relativeFile.replace(/^fixtures\/a2ui\//u, '');
        expect(files).toContain(file);
        const fixture = load(file);
        const results = replay(fixture) as { readonly success: boolean }[];
        if (scenario.terminalState.messageResults !== undefined) {
          expect(results.map((result) => (result.success ? 'success' : 'failure'))).toEqual(
            scenario.terminalState.messageResults,
          );
        }
      }
    },
  );

  /** Red proof: a drifted messageResults summary must fail this gate. */
  it('rejects a planted violation: messageResults drifted from the real replay', () => {
    const scenario = parseScenarios.find((entry) => entry.id === 'rejected-malformed-payload');
    expect(scenario).toBeDefined();
    const fixture = load('rejected-malformed-payload.json');
    const results = replay(fixture) as { readonly success: boolean }[];
    expect(results.map((result) => (result.success ? 'success' : 'failure'))).toEqual(
      scenario!.terminalState.messageResults,
    );
    const planted = { ...scenario!, terminalState: { messageResults: ['success'] } };
    expect(results.map((result) => (result.success ? 'success' : 'failure'))).not.toEqual(
      planted.terminalState.messageResults,
    );
  });
});
