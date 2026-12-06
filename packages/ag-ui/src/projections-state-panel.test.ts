import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createAgentRunViewModel, reduceAgUiEvents, type AgentRunViewModel } from './reducer.js';
import { createAgentRunStore } from './store.js';
import {
  DEFAULT_STATE_PANEL_LABEL,
  STATE_CHANGE_TIME_UNKNOWN,
  STATE_PANEL_PROJECTION_LIMITS,
  toStatePanelProps,
  toSurfaceState,
  type StatePanelProps,
} from './projections.js';

/**
 * `toStatePanelProps` over every recorded stream, plus the two facts only one
 * of them can prove.
 *
 * The directory is the manifest, exactly as `golden-fixtures.test.ts` uses it:
 * a stream added later is swept the moment it lands. What the sweep asserts is
 * totality — no recording makes the mapper throw, and no recording makes it
 * hand the panel a value the panel's own schema would reject. The two named
 * cases below cover what a sweep cannot: the stale-base conflict, which only
 * `state-delta-out-of-order` produces, and change detection, which is a
 * two-snapshot question a single recording cannot ask.
 */

const FIXTURE_DIR = join(import.meta.dirname, '../../../fixtures/ag-ui');

function fixtureFiles(): readonly string[] {
  return readdirSync(FIXTURE_DIR)
    .filter((entry) => entry.endsWith('.json'))
    .sort();
}

function replay(file: string): AgentRunViewModel {
  const fixture = JSON.parse(readFileSync(join(FIXTURE_DIR, file), 'utf8')) as {
    readonly events: readonly unknown[];
  };
  return reduceAgUiEvents(createAgentRunViewModel(), fixture.events);
}

/** The bounds the entry's Zod schema enforces, checked without loading it. */
function expectWithinBounds(props: StatePanelProps): void {
  expect(props.label.length).toBeGreaterThan(0);
  expect(props.label.length).toBeLessThanOrEqual(160);
  expect(props.fields.length).toBeLessThanOrEqual(STATE_PANEL_PROJECTION_LIMITS.fields);
  expect(props.changes.length).toBeLessThanOrEqual(STATE_PANEL_PROJECTION_LIMITS.changes);
  expect(props.conflict.length).toBeLessThanOrEqual(STATE_PANEL_PROJECTION_LIMITS.conflict);

  const ids = new Set<string>();
  for (const field of props.fields) {
    expect(field.id.length).toBeGreaterThan(0);
    expect(field.id.length).toBeLessThanOrEqual(STATE_PANEL_PROJECTION_LIMITS.path);
    expect(field.path.length).toBeGreaterThan(0);
    expect(field.path.length).toBeLessThanOrEqual(STATE_PANEL_PROJECTION_LIMITS.path);
    expect(field.value.length).toBeLessThanOrEqual(STATE_PANEL_PROJECTION_LIMITS.value);
    expect(['added', 'changed', 'removed', 'unchanged']).toContain(field.change);
    expect(typeof field.conflict).toBe('boolean');
    expect(ids.has(field.id)).toBe(false);
    ids.add(field.id);
  }

  const changeIds = new Set<string>();
  for (const change of props.changes) {
    expect(change.at.length).toBeGreaterThan(0);
    expect(change.at.length).toBeLessThanOrEqual(64);
    expect(['added', 'changed', 'removed', 'unchanged']).toContain(change.change);
    expect(change.summary === undefined || change.summary.length > 0).toBe(true);
    expect(changeIds.has(change.id)).toBe(false);
    changeIds.add(change.id);
  }
}

describe('toStatePanelProps is total over every recorded stream', () => {
  it('has recordings to sweep — a vacuous sweep passes forever', () => {
    expect(fixtureFiles().length).toBeGreaterThanOrEqual(5);
    expect(fixtureFiles()).toContain('state-delta-out-of-order.json');
  });

  it.each(fixtureFiles())('%s projects within the panel schema bounds', (file) => {
    const snapshot = replay(file);
    expectWithinBounds(toStatePanelProps(snapshot));
    // The same recording asked as a two-snapshot question: replaying against
    // the empty run is the widest possible diff, so if any recording can make
    // the change detector produce an out-of-bounds row it is this call.
    expectWithinBounds(
      toStatePanelProps(snapshot, { previous: createAgentRunViewModel(), at: '14:02' }),
    );
  });

  it('never throws on a snapshot cast from untyped host code', () => {
    const hostile = {
      ...createAgentRunViewModel(),
      state: { nested: { deep: { deeper: { deepest: { and: { on: { and: { on: 1 } } } } } } } },
    } as unknown as AgentRunViewModel;
    expect(() => toStatePanelProps(hostile)).not.toThrow();
    // The walk stops rather than recursing forever, and summarises the branch
    // it stopped at by size instead of dropping it.
    const props = toStatePanelProps(hostile);
    expect(props.fields.length).toBeGreaterThan(0);
    expect(props.fields.at(-1)?.value).toMatch(/field|1$/);
  });
});

describe('the conflict marker is derived from the refused patch', () => {
  const snapshot = replay('state-delta-out-of-order.json');

  it('names the refused revision in the panel copy', () => {
    const props = toStatePanelProps(snapshot);
    // The reducer records exactly one invalid-patch issue for the guarded
    // delta; the panel shows that message rather than inventing one.
    expect(props.conflict).toBe('Test operation failed at "/revision".');
  });

  it('marks the row the refused patch targeted, and only that row', () => {
    const props = toStatePanelProps(snapshot);
    const conflicted = props.fields.filter((field) => field.conflict);
    expect(conflicted.map((field) => field.path)).toEqual(['/revision']);
  });

  it('keeps the committed value, because the whole patch was rejected', () => {
    const props = toStatePanelProps(snapshot);
    expect(props.fields.find((field) => field.path === '/revision')?.value).toBe('2');
    expect(props.fields.find((field) => field.path === '/approvals/call-1/status')?.value).toBe(
      'pending',
    );
  });

  it('reports no conflict on a stream whose deltas all applied', () => {
    expect(toStatePanelProps(replay('approval-snapshot-then-delta.json')).conflict).toBe('');
    expect(
      toStatePanelProps(replay('approval-snapshot-then-delta.json')).fields.some(
        (field) => field.conflict,
      ),
    ).toBe(false);
  });
});

describe('change detection is a two-snapshot question, asked as one', () => {
  const before = reduceAgUiEvents(createAgentRunViewModel(), [
    { type: 'RUN_STARTED', threadId: 't', runId: 'r' },
    { type: 'STATE_SNAPSHOT', snapshot: { revision: 1, draft: { owner: 'ada' } } },
  ]);
  const after = reduceAgUiEvents(before, [
    {
      type: 'STATE_DELTA',
      delta: [
        { op: 'replace', path: '/revision', value: 2 },
        { op: 'remove', path: '/draft/owner' },
        { op: 'add', path: '/draft/title', value: 'Refund policy' },
      ],
    },
  ]);

  it('calls every row unchanged when no previous snapshot is supplied', () => {
    const props = toStatePanelProps(after);
    expect(props.fields.every((field) => field.change === 'unchanged')).toBe(true);
    expect(props.changes).toEqual([]);
  });

  it('names each row that moved, and keeps a removed row visible', () => {
    const props = toStatePanelProps(after, { previous: before, at: '14:02' });
    const byPath = new Map(props.fields.map((field) => [field.path, field]));
    expect(byPath.get('/revision')?.change).toBe('changed');
    expect(byPath.get('/draft/title')?.change).toBe('added');
    expect(byPath.get('/draft/owner')?.change).toBe('removed');
    expect(byPath.get('/draft/owner')?.value).toBe('');
  });

  it('carries the host time onto the discovered changes', () => {
    const props = toStatePanelProps(after, { previous: before, at: '14:02' });
    expect(props.changes.length).toBe(3);
    expect(props.changes.every((change) => change.at === '14:02')).toBe(true);
    expect(props.changes.find((change) => change.path === '/revision')?.summary).toBe('1 to 2');
  });

  it('falls back to a placeholder rather than reading a clock', () => {
    const props = toStatePanelProps(after, { previous: before });
    expect(props.changes.every((change) => change.at === STATE_CHANGE_TIME_UNKNOWN)).toBe(true);
  });

  it('is deterministic: the same inputs project to the same props', () => {
    const first = toStatePanelProps(after, { previous: before, at: '14:02' });
    const second = toStatePanelProps(after, { previous: before, at: '14:02' });
    expect(second).toEqual(first);
  });

  it('accumulates history without doubling it when the same call repeats', () => {
    const first = toStatePanelProps(after, { previous: before, at: '14:02' });
    const again = toStatePanelProps(after, {
      previous: before,
      at: '14:02',
      history: first.changes,
    });
    expect(again.changes).toEqual(first.changes);
  });

  it('bounds the history it carries forward', () => {
    const history = Array.from({ length: STATE_PANEL_PROJECTION_LIMITS.changes }, (_unused, index) => ({
      id: `old-${index}`,
      path: '/revision',
      change: 'changed' as const,
      at: '13:00',
    }));
    const props = toStatePanelProps(after, { previous: before, at: '14:02', history });
    expect(props.changes.length).toBe(STATE_PANEL_PROJECTION_LIMITS.changes);
    expect(props.changes[0]?.at).toBe('14:02');
  });

  it('escapes a pointer segment rather than splitting the path', () => {
    const escaped = reduceAgUiEvents(createAgentRunViewModel(), [
      { type: 'RUN_STARTED', threadId: 't', runId: 'r' },
      { type: 'STATE_SNAPSHOT', snapshot: { 'a/b': 1, 'c~d': 2 } },
    ]);
    expect(toStatePanelProps(escaped).fields.map((field) => field.path)).toEqual([
      '/a~1b',
      '/c~0d',
    ]);
  });

  it('labels the panel, and lets the host override the label', () => {
    expect(toStatePanelProps(after).label).toBe(DEFAULT_STATE_PANEL_LABEL);
    expect(toStatePanelProps(after, { label: 'Working document' }).label).toBe('Working document');
  });
});

describe('the state surface decides its designed state where every other surface does', () => {
  const started = [{ type: 'RUN_STARTED', threadId: 't', runId: 'r' }] as const;

  it('is empty before a run, and loading once a run holds no state yet', () => {
    expect(toSurfaceState(createAgentRunViewModel(), 'state')).toBe('empty');
    expect(toSurfaceState(reduceAgUiEvents(createAgentRunViewModel(), started), 'state')).toBe(
      'loading',
    );
  });

  it('is streaming while the run can still patch it, and ready once it cannot', () => {
    const running = reduceAgUiEvents(createAgentRunViewModel(), [
      ...started,
      { type: 'STATE_SNAPSHOT', snapshot: { revision: 1 } },
    ]);
    expect(toSurfaceState(running, 'state')).toBe('streaming');
    const finished = reduceAgUiEvents(running, [
      { type: 'RUN_FINISHED', threadId: 't', runId: 'r', outcome: { type: 'success' } },
    ]);
    expect(toSurfaceState(finished, 'state')).toBe('ready');
  });

  it('goes offline on a transport failure, keeping the fields it already has', () => {
    const store = createAgentRunStore();
    store.dispatchMany([...started, { type: 'STATE_SNAPSHOT', snapshot: { revision: 1 } }]);
    const dropped = store.failTransport('The connection dropped mid-run.');
    const props = toStatePanelProps(dropped);
    expect(props.state).toBe('offline');
    expect(props.fields.map((field) => field.path)).toEqual(['/revision']);
  });

  it('goes to error only when a failed run left nothing to show', () => {
    const failed = reduceAgUiEvents(createAgentRunViewModel(), [
      ...started,
      { type: 'RUN_ERROR', message: 'The model refused the request.' },
    ]);
    expect(toSurfaceState(failed, 'state')).toBe('error');

    const failedWithState = reduceAgUiEvents(createAgentRunViewModel(), [
      ...started,
      { type: 'STATE_SNAPSHOT', snapshot: { revision: 1 } },
      { type: 'RUN_ERROR', message: 'The model refused the request.' },
    ]);
    // The run failed, but the last known state is still true and still worth
    // reading. The failure is the host's to render beside it.
    expect(toSurfaceState(failedWithState, 'state')).toBe('ready');
  });
});
