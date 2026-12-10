import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { createAgentRunViewModel, reduceAgUiEvents, type AgentRunViewModel } from './reducer.js';
import {
  TIMELINE_PROJECTION_ORDER,
  TRANSCRIPT_TIME_UNKNOWN,
  toTimelineEntries,
  toTranscriptEntries,
} from './projections.js';
import { activeAssistantText } from './selectors.js';

/**
 * The timeline projection, the per-message timestamp, and the streaming-text
 * selector — the three things `agent-workbench/src/projections.ts` still held
 * that `packages/ag-ui` did not (issue #166).
 *
 * The render half follows `projections-render.test.ts`: the Timeline's Zod
 * schema is not its runtime validator either. `isEntry`
 * (`timeline.ts:86-95`) rejects a blank id, title or `at`, and the duplicate
 * check in `stateKind` (`timeline.ts:171-173`) fails the WHOLE component, so a
 * schema-valid projection can still replace the entire run with an error
 * block. The built element is loaded by absolute path through a non-literal
 * dynamic import, which keeps `@ahling_dev/agent-ui-core` out of this package's
 * type graph. Run `pnpm build:packages` before invoking Vitest directly.
 */

const DIST_ROOT = resolve(import.meta.dirname, '../../core/dist/components');

interface SurfaceElement extends HTMLElement {
  label: string;
  entries: unknown;
  order: string;
  state: string;
  readonly updateComplete: Promise<unknown>;
}

async function mountTimeline(entries: unknown, state = 'ready'): Promise<SurfaceElement> {
  const element = document.createElement('aui-timeline') as SurfaceElement;
  element.label = 'Run activity';
  element.state = state;
  element.order = TIMELINE_PROJECTION_ORDER;
  element.entries = entries;
  document.body.append(element);
  await element.updateComplete;
  return element;
}

function renderedHtml(element: SurfaceElement): string {
  return element.shadowRoot?.innerHTML ?? '';
}

function renderedState(element: SurfaceElement): string {
  return /class="state"[^>]*data-kind="([a-z]+)"/.exec(renderedHtml(element))?.[1] ?? 'none';
}

const STAMP = Date.UTC(2026, 8, 3, 9, 42, 0);

/** A run whose steps deliberately share a name, and whose calls have no time. */
function collidingRun(): AgentRunViewModel {
  return reduceAgUiEvents(createAgentRunViewModel(), [
    { type: 'RUN_STARTED', threadId: 'thread', runId: 'run', timestamp: STAMP },
    { type: 'STEP_STARTED', stepName: 'research', timestamp: STAMP + 1_000 },
    { type: 'STEP_FINISHED', stepName: 'research', timestamp: STAMP + 2_000 },
    { type: 'STEP_STARTED', stepName: 'research', timestamp: STAMP + 3_000 },
    { type: 'TOOL_CALL_START', toolCallId: 'tool-1', toolCallName: 'search_notes' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 'tool-1', delta: '{"query":"release"}' },
    { type: 'TOOL_CALL_END', toolCallId: 'tool-1' },
    { type: 'TOOL_CALL_RESULT', toolCallId: 'tool-1', messageId: 'tm1', content: '{"hits":3}' },
    { type: 'RUN_FINISHED', threadId: 'thread', runId: 'run', outcome: { type: 'success' } },
  ]);
}

describe('toTimelineEntries never costs the reader the whole run', () => {
  beforeAll(async () => {
    await import(pathToFileURL(resolve(DIST_ROOT, 'timeline', 'timeline.js')).href);
  });

  it('gives repeated step names distinct ids', () => {
    const entries = toTimelineEntries(collidingRun());
    const ids = entries.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('step-research');
    expect(ids).toContain('step-research~2');
  });

  it('gives every entry a non-blank id, title and time', () => {
    for (const entry of toTimelineEntries(collidingRun())) {
      expect(entry.id.trim()).not.toBe('');
      expect(entry.title.trim()).not.toBe('');
      expect(entry.at.trim()).not.toBe('');
    }
  });

  it('renders the run rather than an error block', async () => {
    const element = await mountTimeline(toTimelineEntries(collidingRun()));
    expect(renderedState(element)).toBe('none');
    expect(renderedHtml(element)).toContain('Run started');
    expect(renderedHtml(element)).toContain('search_notes');
  });

  it('proves the duplicate-id trap it avoids is real', async () => {
    // Two entries sharing an id — what `step-${name}` produces without the
    // suffix. The whole component goes to error, not the second entry.
    const element = await mountTimeline([
      { id: 'step-research', title: 'research', at: '09:42' },
      { id: 'step-research', title: 'research', at: '09:45' },
    ]);
    expect(renderedState(element)).toBe('error');
  });

  it('composes run start, steps, tool calls and run end, oldest-first', () => {
    const entries = toTimelineEntries(collidingRun());
    expect(entries.at(0)?.id).toBe('run-started');
    expect(entries.at(-1)?.id).toBe('run-finished');
    expect(entries.map((entry) => entry.actor)).toEqual([
      'agent',
      'step',
      'step',
      'tool',
      'agent',
    ]);
    expect(TIMELINE_PROJECTION_ORDER).toBe('oldest-first');
  });

  it('never prints a time earlier than the entry above it', () => {
    // The regression that motivated `toolCallTime`. Anchoring a call to the
    // run's `startedAt` put it BEFORE the steps printed above it, so an
    // oldest-first list visibly jumped backwards. Asserting only entries[0],
    // entries[1] and entries.at(-1) left exactly that value unchecked.
    const stamped = reduceAgUiEvents(createAgentRunViewModel(), [
      { type: 'RUN_STARTED', threadId: 'thread', runId: 'run', timestamp: STAMP },
      { type: 'STEP_STARTED', stepName: 'research', timestamp: STAMP + 1_000 },
      { type: 'STEP_FINISHED', stepName: 'research', timestamp: STAMP + 2_000 },
      {
        type: 'TEXT_MESSAGE_START',
        messageId: 'a1',
        role: 'assistant',
        timestamp: STAMP + 3_000,
      },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'a1', delta: 'Looking it up.' },
      { type: 'TEXT_MESSAGE_END', messageId: 'a1' },
      {
        type: 'TOOL_CALL_START',
        toolCallId: 'tool-1',
        toolCallName: 'search_notes',
        parentMessageId: 'a1',
      },
      { type: 'TOOL_CALL_ARGS', toolCallId: 'tool-1', delta: '{"query":"release"}' },
      { type: 'TOOL_CALL_END', toolCallId: 'tool-1' },
      {
        type: 'TOOL_CALL_RESULT',
        toolCallId: 'tool-1',
        messageId: 'tm1',
        content: '{"hits":3}',
        timestamp: STAMP + 4_000,
      },
    ]);
    const times = toTimelineEntries(stamped)
      .map((entry) => entry.at)
      .filter((value) => value !== TRANSCRIPT_TIME_UNKNOWN);
    expect(times.length).toBeGreaterThan(2);
    expect([...times].sort()).toEqual(times);
    // Specifically: the call takes its parent turn's time, not the run's start.
    const tool = toTimelineEntries(stamped).find((entry) => entry.actor === 'tool');
    expect(tool?.at).toBe(new Date(STAMP + 3_000).toISOString());
  });

  it('leaves an untimed call on the placeholder rather than the run start', () => {
    // `collidingRun`'s call has no timed parent turn. Borrowing the run's
    // `startedAt` would print a time earlier than the steps above it.
    const tool = toTimelineEntries(collidingRun()).find((entry) => entry.actor === 'tool');
    expect(tool?.at).toBe(TRANSCRIPT_TIME_UNKNOWN);
  });

  it('honours the include options and stays renderable when both are off', async () => {
    const entries = toTimelineEntries(collidingRun(), {
      includeSteps: false,
      includeToolCalls: false,
    });
    expect(entries.map((entry) => entry.id)).toEqual(['run-started', 'run-finished']);
    expect(renderedState(await mountTimeline(entries))).toBe('none');
  });

  it('never leaves a blank time when a host formatter returns one', () => {
    // The fallback is the deterministic time itself, not the placeholder: the
    // placeholder is for a run that records no time, and this run records one.
    // What matters is only that nothing blank reaches the component.
    const entries = toTimelineEntries(collidingRun(), { at: () => '   ' });
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) expect(entry.at.trim()).not.toBe('');
    // Each entry falls back to its own time: the run's start, then each step's.
    expect(entries[0]?.at).toBe(new Date(STAMP).toISOString());
    expect(entries[1]?.at).toBe(new Date(STAMP + 1_000).toISOString());
    // The fixture's RUN_FINISHED carries no timestamp, so the run's end is the
    // one entry with nothing to fall back to.
    expect(entries.at(-1)?.at).toBe(TRANSCRIPT_TIME_UNKNOWN);
  });

  it('falls back to the placeholder when there is no time to fall back to', () => {
    const entries = toTimelineEntries(createAgentRunViewModel(), { at: () => '' });
    for (const entry of entries) expect(entry.at).toBe(TRANSCRIPT_TIME_UNKNOWN);
  });

  it('renders an empty run without a time as the placeholder, not a crash', () => {
    const entries = toTimelineEntries(createAgentRunViewModel());
    expect(entries).toHaveLength(1);
    expect(entries[0]?.at).toBe(TRANSCRIPT_TIME_UNKNOWN);
  });
});

describe('a turn carries the time its event stamped', () => {
  it('renders the message timestamp as ISO rather than the placeholder', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), [
      { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
      { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant', timestamp: STAMP },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Northwind renews in March.' },
      { type: 'TEXT_MESSAGE_END', messageId: 'm1' },
    ]);
    expect(snapshot.messages[0]?.at).toBe(STAMP);
    expect(toTranscriptEntries(snapshot)[0]?.at).toBe(new Date(STAMP).toISOString());
  });

  it('keeps the placeholder when the stream stamps nothing', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), [
      { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
      { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'No time on this stream.' },
      { type: 'TEXT_MESSAGE_END', messageId: 'm1' },
    ]);
    expect(snapshot.messages[0]?.at).toBeUndefined();
    expect(toTranscriptEntries(snapshot)[0]?.at).toBe(TRANSCRIPT_TIME_UNKNOWN);
  });

  it('lets a host formatter still win', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), [
      { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
      { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant', timestamp: STAMP },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Formatted by the host.' },
      { type: 'TEXT_MESSAGE_END', messageId: 'm1' },
    ]);
    expect(toTranscriptEntries(snapshot, { at: () => '09:42' })[0]?.at).toBe('09:42');
  });
});

describe('activeAssistantText reads the run’s own pointer', () => {
  const streaming = (): AgentRunViewModel =>
    reduceAgUiEvents(createAgentRunViewModel(), [
      { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
      { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Half a th' },
    ]);

  it('returns the unfinished turn while it streams', () => {
    expect(activeAssistantText(streaming())).toBe('Half a th');
  });

  it('returns nothing once the turn settles', () => {
    const settled = reduceAgUiEvents(streaming(), [{ type: 'TEXT_MESSAGE_END', messageId: 'm1' }]);
    expect(activeAssistantText(settled)).toBe('');
  });

  it('returns nothing on a run that has said nothing', () => {
    expect(activeAssistantText(createAgentRunViewModel())).toBe('');
  });
});
