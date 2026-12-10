import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createAgentRunViewModel, reduceAgUiEvents, type AgentRunViewModel } from './reducer.js';
import {
  activeTaskId,
  toReasoningPanelProps,
  toStatePanelProps,
  toTaskListItems,
  TIMELINE_PROJECTION_ORDER,
  toTimelineEntries,
  toToolCallCardProps,
  toTranscriptEntries,
} from './projections.js';

/**
 * Proves the projections against the real catalog contract.
 *
 * `packages/core/dist/catalog.json` records property descriptors, not JSON
 * Schema, so the props contract only exists as the Zod schema on each built
 * component entry. This file therefore loads the BUILT modules under
 * `packages/core/dist/components/<name>/<name>.js` by absolute path at
 * runtime: a dynamic, non-literal import keeps `@ahling_dev/agent-ui-core` out
 * of the ag-ui type graph and out of its dependencies, while still checking
 * the shipped schema rather than a copy of it. `pnpm test` and `pnpm gate`
 * both run `build:packages` before Vitest, so the dist is present and is the
 * bundled form; a bare `tsc -b` writes its own output over the same directory,
 * so run `pnpm build:packages` before this suite when invoking Vitest directly.
 */

const DIST_ROOT = resolve(import.meta.dirname, '../../core/dist/components');

async function entryOf(component: string, exportName: string): Promise<{
  props: { safeParse: (value: unknown) => { success: boolean; error?: unknown } };
}> {
  const specifier = pathToFileURL(resolve(DIST_ROOT, component, `${component}.js`)).href;
  const module = (await import(specifier)) as Record<string, unknown>;
  const entry = module[exportName];
  if (entry === undefined) {
    throw new Error(
      `${component} dist is missing ${exportName}. Run pnpm build:packages before this suite.`,
    );
  }
  return entry as { props: { safeParse: (value: unknown) => { success: boolean } } };
}

function expectValid(schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown): void {
  const result = schema.safeParse(value) as { success: boolean; error?: { message?: string } };
  expect(result.success, JSON.stringify(result.error?.message ?? '')).toBe(true);
}

function reduceRun(): AgentRunViewModel {
  return reduceAgUiEvents(createAgentRunViewModel(), [
    { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
    { type: 'STEP_STARTED', stepName: 'research' },
    { type: 'TEXT_MESSAGE_START', messageId: 'u1', role: 'user' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'u1', delta: 'Find the release notes.' },
    { type: 'TEXT_MESSAGE_END', messageId: 'u1' },
    { type: 'REASONING_MESSAGE_CHUNK', messageId: 'r1', delta: 'Checked the tag index.' },
    { type: 'TOOL_CALL_START', toolCallId: 'tool-1', toolCallName: 'search_notes' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 'tool-1', delta: '{"query":"release"}' },
    { type: 'TOOL_CALL_END', toolCallId: 'tool-1' },
    { type: 'TOOL_CALL_RESULT', toolCallId: 'tool-1', messageId: 'tm1', content: '{"hits":3}' },
    { type: 'STEP_FINISHED', stepName: 'research' },
    { type: 'STEP_STARTED', stepName: 'summarise' },
    { type: 'TEXT_MESSAGE_START', messageId: 'a1', role: 'assistant' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a1', delta: 'Three notes matched.' },
    { type: 'TEXT_MESSAGE_END', messageId: 'a1' },
  ]);
}

const EMPTY = createAgentRunViewModel();

describe('projections satisfy the catalog props schemas', () => {
  it('toToolCallCardProps parses as aui-tool-call-card props', async () => {
    const entry = await entryOf('tool-call-card', 'ToolCallCardEntry');
    expectValid(entry.props, toToolCallCardProps(reduceRun(), 'tool-1'));
    expectValid(entry.props, toToolCallCardProps(EMPTY, 'missing'));
  });

  it('toTranscriptEntries parses as aui-transcript props', async () => {
    const entry = await entryOf('transcript', 'TranscriptEntryDefinition');
    expectValid(entry.props, {
      label: 'Conversation',
      entries: toTranscriptEntries(reduceRun()),
      state: 'ready',
    });
    expectValid(entry.props, { label: 'Conversation', entries: toTranscriptEntries(EMPTY), state: 'empty' });
  });

  it('toReasoningPanelProps parses as aui-reasoning-panel props', async () => {
    const entry = await entryOf('reasoning-panel', 'ReasoningPanelEntry');
    expectValid(entry.props, toReasoningPanelProps(reduceRun()));
    expectValid(entry.props, toReasoningPanelProps(EMPTY));
  });

  it('toStatePanelProps parses as aui-state-panel props', async () => {
    const entry = await entryOf('state-panel', 'StatePanelEntry');
    const before = reduceAgUiEvents(createAgentRunViewModel(), [
      { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
      { type: 'STATE_SNAPSHOT', snapshot: { revision: 1, draft: { owner: 'ada' } } },
    ]);
    const after = reduceAgUiEvents(before, [
      {
        type: 'STATE_DELTA',
        delta: [
          { op: 'test', path: '/revision', value: 99 },
          { op: 'replace', path: '/revision', value: 2 },
        ],
      },
      {
        type: 'STATE_DELTA',
        delta: [
          { op: 'remove', path: '/draft/owner' },
          { op: 'add', path: '/draft/title', value: 'Refund policy' },
        ],
      },
    ]);
    // Every shape the mapper can emit in one payload: added, changed, removed
    // and unchanged rows, a refused patch, and a populated history.
    expectValid(entry.props, toStatePanelProps(after, { previous: before, at: '14:02' }));
    expectValid(entry.props, toStatePanelProps(EMPTY));
  });

  it('toTaskListItems parses as aui-task-list props', async () => {
    const entry = await entryOf('task-list', 'TaskListEntry');
    const tasks = toTaskListItems(reduceRun());
    expectValid(entry.props, {
      label: 'Run steps',
      tasks,
      current: activeTaskId(tasks),
      state: 'ready',
    });
    expectValid(entry.props, { label: 'Run steps', tasks: toTaskListItems(EMPTY), current: '', state: 'empty' });
  });

  it('toTimelineEntries parses as aui-timeline props', async () => {
    const entry = await entryOf('timeline', 'TimelineEntryDefinition');
    expectValid(entry.props, {
      label: 'Run activity',
      entries: toTimelineEntries(reduceRun()),
      order: TIMELINE_PROJECTION_ORDER,
      state: 'ready',
    });
    expectValid(entry.props, {
      label: 'Run activity',
      entries: toTimelineEntries(EMPTY),
      order: TIMELINE_PROJECTION_ORDER,
      state: 'ready',
    });
  });
});
