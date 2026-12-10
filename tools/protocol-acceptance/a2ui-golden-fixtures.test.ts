import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createA2UIRuntime,
  toA2UICatalog,
  type A2UIRuntimeOptions,
  type A2UIRuntimeSnapshot,
} from '@ahling_dev/agent-ui-a2ui';
import { ToolCallCardEntry } from '@ahling_dev/agent-ui-core/components/tool-call-card';
import { HonestStateEntry } from '@ahling_dev/agent-ui-core/components/honest-state';
import { ListRowEntry } from '@ahling_dev/agent-ui-core/components/list-row';
import { DialogEntry } from '@ahling_dev/agent-ui-core/components/dialog';

/**
 * Golden replay for A2UI, the declarative twin of
 * `packages/ag-ui/src/golden-fixtures.test.ts`: every message sequence in
 * `fixtures/a2ui/` is applied against the real runtime and compared with the
 * snapshot recorded beside it. The directory is the manifest — a new fixture
 * is covered the moment it lands — and `scripts/snapshot-a2ui.mts`
 * regenerates the expectations so a runtime change arrives as a reviewed
 * diff instead of a hand-edited one.
 *
 * Scoped to what a pure message-log replay can actually exercise: surface
 * creation, component-tree and data-model updates, atomic validation, and
 * the theme/accessibility metadata bridge #33 was opened to prove. Routing a
 * user's approve/decline decision through a declared `action` requires
 * rendering the resolved tree and dispatching a real event — that path is
 * covered by `tools/visual/cross-protocol-render-equivalence.spec.ts`, not
 * here.
 *
 * `fixtures/a2ui/` holds a second fixture layer alongside this one: parse-
 * boundary fixtures (`layer: "parse"`) replayed by
 * `packages/a2ui/src/protocol-fixtures.test.ts` against `parseA2UIMessage`
 * directly, one message at a time, with no folded surface tree. Both
 * harnesses `readdirSync` the same directory and filter to their own
 * `layer`, so a fixture is unambiguous about which replay it expects
 * regardless of filename.
 */

const FIXTURE_DIR = join(import.meta.dirname, '../../fixtures/a2ui');
const CATALOG = toA2UICatalog([ToolCallCardEntry, HonestStateEntry, ListRowEntry, DialogEntry]);
const LAYER = 'runtime';

interface GoldenFixture {
  readonly name: string;
  readonly layer: 'runtime' | 'parse';
  readonly description: string;
  readonly messages: readonly unknown[];
  readonly runtimeOptions?: Partial<Pick<A2UIRuntimeOptions, 'onUnknownComponent'>>;
  readonly expected: A2UIRuntimeSnapshot;
  readonly expectedResults?: readonly boolean[];
}

interface ReplayResult {
  readonly snapshot: A2UIRuntimeSnapshot;
  readonly results: readonly boolean[];
}

function fixtureFiles(): readonly string[] {
  return readdirSync(FIXTURE_DIR)
    .filter((entry) => entry.endsWith('.json'))
    .filter((entry) => (JSON.parse(readFileSync(join(FIXTURE_DIR, entry), 'utf8')) as GoldenFixture).layer === LAYER)
    .sort();
}

function load(file: string): GoldenFixture {
  return JSON.parse(readFileSync(join(FIXTURE_DIR, file), 'utf8')) as GoldenFixture;
}

/** One message at a time, like `reduceAgUiEvents`, so each message's own ok/errors are inspectable. */
function replay(fixture: GoldenFixture): ReplayResult {
  const runtime = createA2UIRuntime({
    catalog: CATALOG,
    ...(fixture.runtimeOptions ?? {}),
  } as A2UIRuntimeOptions);
  const results = fixture.messages.map((message) => runtime.apply(message as never).ok);
  return { snapshot: runtime.getSnapshot(), results };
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

function matchesGolden(fixture: GoldenFixture): boolean {
  const { snapshot, results } = replay(fixture);
  if (canonical(snapshot) !== canonical(fixture.expected)) return false;
  if (fixture.expectedResults === undefined) return true;
  return canonical(results) === canonical(fixture.expectedResults);
}

const files = fixtureFiles();

describe('A2UI golden fixtures', () => {
  it('discovers every fixture in the directory', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it.each(files)('%s replays to its recorded snapshot', (file) => {
    const fixture = load(file);
    expect(fixture.name).toBe(file.replace(/\.json$/u, ''));
    expect(fixture.description.length).toBeGreaterThan(0);
    expect(fixture.messages.length).toBeGreaterThan(0);
    const { snapshot, results } = replay(fixture);
    expect(snapshot).toEqual(fixture.expected);
    if (fixture.expectedResults !== undefined) {
      expect(results).toEqual(fixture.expectedResults);
    }
  });

  it('rejects an invalid batch atomically, leaving the committed surface untouched', () => {
    const fixture = load('atomic-rejection.json');
    const { results, snapshot } = replay(fixture);
    expect(results.at(-1)).toBe(false);
    expect(results.slice(0, -1).every(Boolean)).toBe(true);
    const root = snapshot.surfaces[0]?.nodes.find((node) => node.id === 'root');
    expect(root?.props['phase']).toBe('awaiting-approval');
  });

  it('substitutes an unregistered component with HonestState only under text-fallback', () => {
    const fixture = load('unknown-component-text-fallback.json');
    const { snapshot } = replay(fixture);
    const node = snapshot.surfaces[0]?.nodes.find((candidate) => candidate.fallbackFor !== undefined);
    expect(node?.type).toBe('HonestState');
    expect(node?.fallbackFor).toBe('MysteryWidget');
  });

  it('carries surface theme and node accessibility metadata through unchanged', () => {
    const fixture = load('theme-and-accessibility-bridge.json');
    const { snapshot } = replay(fixture);
    const surface = snapshot.surfaces[0];
    expect(surface?.theme).toEqual({ density: 'compact', colorScheme: 'dark', accent: '#3B82F6' });
    expect(surface?.nodes[0]?.accessibility).toEqual({
      label: 'Pending tool approval',
      description: 'Review the content-safe operation before it runs.',
      hidden: false,
      live: 'polite',
    });
  });

  /**
   * Red proof: the gate above is only worth its runtime if a wrong
   * expectation fails it. Each case plants one violation in a real fixture
   * and asserts the comparison rejects it, while the unplanted fixture still
   * passes.
   */
  it.each([
    [
      'drifted revision',
      (fixture: GoldenFixture): GoldenFixture => ({
        ...fixture,
        expected: { ...fixture.expected, revision: fixture.expected.revision + 1 },
      }),
    ],
    [
      'wrong per-message result',
      (fixture: GoldenFixture): GoldenFixture => ({
        ...fixture,
        ...(fixture.expectedResults === undefined
          ? {}
          : { expectedResults: fixture.expectedResults.map(() => true) }),
      }),
    ],
    [
      'surviving mutation from the rejected batch',
      (fixture: GoldenFixture): GoldenFixture => ({
        ...fixture,
        expected: {
          ...fixture.expected,
          surfaces: fixture.expected.surfaces.map((surface, index) =>
            index === 0
              ? {
                  ...surface,
                  nodes: surface.nodes.map((node) =>
                    node.id === 'root' ? { ...node, props: { ...node.props, phase: 'succeeded' } } : node,
                  ),
                }
              : surface,
          ),
        },
      }),
    ],
  ])('rejects a planted violation: %s', (_label, plant) => {
    const fixture = load('atomic-rejection.json');
    expect(matchesGolden(fixture)).toBe(true);
    expect(matchesGolden(plant(fixture))).toBe(false);
  });
});

const SCENARIOS_PATH = join(import.meta.dirname, '../../fixtures/scenarios.json');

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
 * DERIVED from each fixture's own `expectedResults`, not a second source of
 * truth. This confirms the summary matches what the real runtime produces,
 * so the index cannot silently drift.
 */
describe('fixtures/scenarios.json (a2ui runtime layer)', () => {
  const index = loadScenarioIndex();
  const runtimeScenarios = index.scenarios.filter(
    (scenario) => scenario.protocol === 'a2ui' && scenario.layer === 'runtime',
  );

  it('names at least one scenario, and every one of them points at a real fixture', () => {
    expect(runtimeScenarios.length).toBeGreaterThan(0);
    const indexedFiles = new Set(runtimeScenarios.flatMap((scenario) => scenario.files));
    for (const file of files) {
      expect(indexedFiles.has(`fixtures/a2ui/${file}`)).toBe(true);
    }
  });

  it.each(runtimeScenarios.map((scenario) => [scenario.id, scenario] as const))(
    '%s: terminalState matches the real replay',
    (_id, scenario) => {
      expect(scenario.files.length).toBeGreaterThan(0);
      for (const relativeFile of scenario.files) {
        const file = relativeFile.replace(/^fixtures\/a2ui\//u, '');
        expect(files).toContain(file);
        const fixture = load(file);
        const { results } = replay(fixture);
        if (scenario.terminalState.messageResults !== undefined) {
          expect(results.map((ok) => (ok ? 'success' : 'failure'))).toEqual(
            scenario.terminalState.messageResults,
          );
        }
      }
    },
  );

  /** Red proof: a drifted messageResults summary must fail this gate. */
  it('rejects a planted violation: messageResults drifted from the real replay', () => {
    const scenario = runtimeScenarios.find((entry) => entry.id === 'atomic-rejection');
    expect(scenario).toBeDefined();
    const fixture = load('atomic-rejection.json');
    const { results } = replay(fixture);
    expect(results.map((ok) => (ok ? 'success' : 'failure'))).toEqual(scenario!.terminalState.messageResults);
    const planted = { ...scenario!, terminalState: { messageResults: ['success'] } };
    expect(results.map((ok) => (ok ? 'success' : 'failure'))).not.toEqual(planted.terminalState.messageResults);
  });
});
