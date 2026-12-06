import { describe, expect, it } from 'vitest';
import {
  SCENARIO_INDEX_PUBLISHED_FILE,
  SCENARIO_INDEX_REPO_PATHS,
  acceptableScenarioFiles,
  fetchScenarioIndex,
  publishedScenarioFile,
  readScenarioIndex,
  type ScenarioFetch,
} from './scenario-source.js';

/**
 * The scenario index is another lane's contract, and as of `ad999e2` it does not
 * exist on this branch. These tests pin the three things that keeps honest:
 * the agreed shape reads with nothing translated, the shape the reverted work
 * actually used reads but REPORTS every alias it went through, and an absent
 * index is `absent` rather than an error the dojo would have to dress up.
 *
 * Proven red first (transcript in the PR): changing the `label` alias list from
 * `['planScenario', 'name']` to `['name']` fails "reads the reverted index's
 * shape and reports every alias"; changing the 404 branch to fall through to
 * `malformed` fails "an absent index is a state, not a failure".
 */

const AGREED = {
  scenarios: [
    {
      id: 'tool-call-timeout',
      label: 'Tool call times out',
      description: 'The tool never answers and the run reports it.',
      category: 'ag-ui',
      files: ['fixtures/ag-ui/tool-call-timeout.json'],
      expectedTerminalState: { status: 'error' },
      expectsFailure: true,
    },
    {
      id: 'payload-refused',
      label: 'A2UI payload refused',
      description: 'An unknown component fails the message closed.',
      category: 'a2ui',
      files: ['fixtures/a2ui/payload-refused.json'],
      expectedTerminalState: { messageResults: ['failure'] },
      expectsFailure: true,
    },
  ],
};

/** The shape the reverted wave-1 index actually used. */
const LEGACY = {
  version: 1,
  protocols: { 'ag-ui': { directory: 'fixtures/ag-ui' } },
  scenarios: [
    {
      id: 'tool-call-timeout',
      planScenario: 'tool timeout',
      description: 'The tool never answers.',
      protocol: 'ag-ui',
      files: ['fixtures/ag-ui/tool-call-timeout.json'],
      terminalState: { status: 'error' },
    },
  ],
};

function responder(body: unknown, status = 200): ScenarioFetch {
  return async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });
}

describe('the agreed index shape', () => {
  it('reads with nothing translated', () => {
    const index = readScenarioIndex(AGREED);
    expect(index.kind).toBe('published');
    if (index.kind !== 'published') return;
    expect(index.compatibilityAliases).toEqual([]);
    expect(index.scenarios.map((entry) => entry.id)).toEqual(['tool-call-timeout', 'payload-refused']);
    expect(index.scenarios[0]?.category).toBe('ag-ui');
    expect(index.scenarios[0]?.expectsFailure).toBe(true);
    expect(index.scenarios[0]?.expectedTerminalState).toEqual({ status: 'error' });
  });
});

describe('the reverted index shape', () => {
  it('reads, and reports every alias it went through', () => {
    const index = readScenarioIndex(LEGACY);
    expect(index.kind).toBe('published');
    if (index.kind !== 'published') return;
    expect(index.scenarios[0]?.label).toBe('tool timeout');
    expect(index.scenarios[0]?.category).toBe('ag-ui');
    expect(index.scenarios[0]?.expectedTerminalState).toEqual({ status: 'error' });
    // The whole point: the translation is visible, so it cannot become
    // permanent by silence.
    expect(index.compatibilityAliases).toEqual([
      'category <- protocol',
      'expectedTerminalState <- terminalState',
      'label <- planScenario',
    ]);
  });

  it('defaults expectsFailure to false, because that field has no alias', () => {
    const index = readScenarioIndex(LEGACY);
    expect(index.kind === 'published' && index.scenarios[0]?.expectsFailure).toBe(false);
  });
});

describe('an unreadable entry is named, not dropped in silence', () => {
  it('skips an entry with no id and keeps the rest', () => {
    const index = readScenarioIndex({
      scenarios: [{ label: 'nameless', category: 'ag-ui' }, ...AGREED.scenarios],
    });
    expect(index.kind).toBe('published');
    if (index.kind !== 'published') return;
    expect(index.scenarios).toHaveLength(2);
    expect(index.skipped).toEqual(['entry 0 has no "id"']);
  });

  it('refuses an unknown category rather than inventing one', () => {
    const index = readScenarioIndex({ scenarios: [{ id: 'x', category: 'grpc', files: [] }] });
    expect(index.kind).toBe('malformed');
    if (index.kind !== 'malformed') return;
    expect(index.problems.join(' ')).toContain('ag-ui, a2ui, mcp-apps');
  });

  it('reports a document with no scenario list at all', () => {
    const index = readScenarioIndex({ version: 1 });
    expect(index.kind).toBe('malformed');
    if (index.kind !== 'malformed') return;
    expect(index.problems[0]).toContain('"scenarios"');
  });
});

describe('files a scenario names are data, not a path the build will trust', () => {
  it('keeps files inside the permitted roots', () => {
    expect(acceptableScenarioFiles(['fixtures/ag-ui/a.json', 'tools/protocol-acceptance/b.json'])).toEqual([
      'fixtures/ag-ui/a.json',
      'tools/protocol-acceptance/b.json',
    ]);
  });

  it('refuses traversal, absolute paths and anything outside those roots', () => {
    expect(
      acceptableScenarioFiles([
        'fixtures/../.env',
        '/etc/passwd',
        'packages/core/src/index.ts',
        '../../secret',
        42,
      ]),
    ).toEqual([]);
  });

  it('publishes a repo-relative file under the scenarios directory', () => {
    expect(publishedScenarioFile('fixtures/ag-ui/a.json')).toBe('scenarios/fixtures/ag-ui/a.json');
  });
});

describe('fetching the published index', () => {
  it('an absent index is a state, not a failure, and names where it looked', async () => {
    const index = await fetchScenarioIndex(responder(undefined, 404));
    expect(index.kind).toBe('absent');
    if (index.kind !== 'absent') return;
    expect(index.triedPaths).toEqual(SCENARIO_INDEX_REPO_PATHS);
    expect(index.triedPaths.length).toBeGreaterThan(0);
  });

  it('asks for the one published filename', async () => {
    const asked: string[] = [];
    await fetchScenarioIndex(async (url) => {
      asked.push(url);
      return { ok: true, status: 200, json: async () => AGREED };
    });
    expect(asked).toEqual([SCENARIO_INDEX_PUBLISHED_FILE]);
  });

  it('reports a transport failure with its own reason rather than pretending it is absent', async () => {
    const index = await fetchScenarioIndex(responder(undefined, 500));
    expect(index.kind).toBe('malformed');
    if (index.kind !== 'malformed') return;
    expect(index.problems[0]).toContain('500');
  });

  it('survives a body that is not JSON', async () => {
    const index = await fetchScenarioIndex(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('Unexpected token <');
      },
    }));
    expect(index.kind).toBe('malformed');
  });
});
