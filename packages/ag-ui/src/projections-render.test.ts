import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { createAgentRunViewModel, reduceAgUiEvents, type AgentRunViewModel } from './reducer.js';
import { TRANSCRIPT_TIME_UNKNOWN, toSurfaceState, toTranscriptEntries } from './projections.js';

/**
 * Proves the projections RENDER, not merely that they parse.
 *
 * `projections-catalog.test.ts` parses every mapper's output with the real
 * catalog Zod schemas. That is the drift test and it is necessary. It is not
 * sufficient: a component's Zod schema is not its runtime validator. The
 * Transcript accepts `at: z.string()` in the schema and then rejects a blank
 * `at` in `isEntry` (`transcript.ts:104-116`), and `stateKind`
 * (`transcript.ts:170-183`) fails the WHOLE component — not the one entry —
 * when any entry fails that check. So a projection can be schema-valid and
 * still replace the entire conversation with an error block.
 *
 * This file mounts the BUILT element and looks at what a reader would see. The
 * dist module is loaded by absolute path through a non-literal dynamic import,
 * the same technique `projections-catalog.test.ts` uses: it keeps
 * `@ahling_dev/agent-ui-core` out of this package's type graph and out of its
 * dependencies. `pnpm test` and `pnpm gate` run `build:packages` first; run
 * `pnpm build:packages` before invoking Vitest directly.
 */

const DIST_ROOT = resolve(import.meta.dirname, '../../core/dist/components');

interface SurfaceElement extends HTMLElement {
  label: string;
  entries: unknown;
  state: string;
  readonly updateComplete: Promise<unknown>;
}

async function define(component: string): Promise<void> {
  const specifier = pathToFileURL(resolve(DIST_ROOT, component, `${component}.js`)).href;
  await import(specifier);
}

async function mountTranscript(entries: unknown, state = 'ready'): Promise<SurfaceElement> {
  const element = document.createElement('aui-transcript') as SurfaceElement;
  element.label = 'Planning conversation';
  element.state = state;
  element.entries = entries;
  document.body.append(element);
  await element.updateComplete;
  return element;
}

function renderedHtml(element: SurfaceElement): string {
  return element.shadowRoot?.innerHTML ?? '';
}

/** The `data-kind` of the rendered state block, or 'none' when content is shown. */
function renderedState(element: SurfaceElement): string {
  return /class="state"[^>]*data-kind="([a-z]+)"/.exec(renderedHtml(element))?.[1] ?? 'none';
}

const ANSWER = 'Northwind renews in March.';

function deliveredRun(): AgentRunViewModel {
  return reduceAgUiEvents(createAgentRunViewModel(), [
    { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
    { type: 'TEXT_MESSAGE_START', messageId: 'm1', role: 'assistant' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: ANSWER },
    { type: 'TEXT_MESSAGE_END', messageId: 'm1' },
    { type: 'RUN_FINISHED', threadId: 'thread', runId: 'run', outcome: { type: 'success' } },
  ]);
}

describe('a blank turn time is not a degraded turn, it is a lost conversation', () => {
  beforeAll(async () => {
    await define('transcript');
  });

  it('renders the error state and shows no message at all when the time is blank', async () => {
    // The exact shape a projection defaulting `at` to an empty string produces.
    // Proven red first: this is why TRANSCRIPT_TIME_UNKNOWN exists.
    const element = await mountTranscript([
      { id: 'm1', speaker: 'agent', content: ANSWER, at: '', status: 'complete' },
    ]);
    expect(renderedState(element)).toBe('error');
    expect(renderedHtml(element)).not.toContain(ANSWER);
  });

  it('renders the conversation when the projection supplies its placeholder', async () => {
    const snapshot = deliveredRun();
    const entries = toTranscriptEntries(snapshot);
    expect(entries[0]?.at).toBe(TRANSCRIPT_TIME_UNKNOWN);

    const element = await mountTranscript(entries, toSurfaceState(snapshot, 'transcript'));
    expect(renderedState(element)).toBe('none');
    expect(renderedHtml(element)).toContain(ANSWER);
  });

  it('renders the conversation when the host supplies real times', async () => {
    const element = await mountTranscript(
      toTranscriptEntries(deliveredRun(), { at: () => '09:42' }),
    );
    expect(renderedState(element)).toBe('none');
    expect(renderedHtml(element)).toContain('09:42');
  });

  it('falls back rather than letting a careless host callback cost the conversation', async () => {
    const entries = toTranscriptEntries(deliveredRun(), { at: () => '   ' });
    expect(entries[0]?.at).toBe(TRANSCRIPT_TIME_UNKNOWN);
    expect(renderedState(await mountTranscript(entries))).toBe('none');
  });
});

describe('the other two shapes the schema accepts and the component refuses', () => {
  beforeAll(async () => {
    await define('transcript');
  });

  it('never emits two streaming turns, which fail the component whole', async () => {
    const hostSeeded = createAgentRunViewModel({
      messages: [
        { id: 'm1', role: 'assistant', text: 'first', status: 'streaming', toolCallIds: [] },
        { id: 'm2', role: 'assistant', text: 'second', status: 'streaming', toolCallIds: [] },
      ],
    });
    const entries = toTranscriptEntries(hostSeeded);
    expect(entries.filter((entry) => entry.status === 'streaming')).toHaveLength(0);

    const element = await mountTranscript(entries);
    expect(renderedState(element)).toBe('none');
    expect(renderedHtml(element)).toContain('second');

    // Proven red first: two streaming turns really do fail the component.
    const broken = entries.map((entry) => ({ ...entry, status: 'streaming' as const }));
    expect(renderedState(await mountTranscript(broken))).toBe('error');
  });

  it('never emits a duplicate or blank id, which fail the component whole', async () => {
    const hostSeeded = createAgentRunViewModel({
      messages: [
        { id: 'm1', role: 'assistant', text: 'first', status: 'complete', toolCallIds: [] },
        { id: 'm1', role: 'assistant', text: 'duplicate', status: 'complete', toolCallIds: [] },
        { id: '  ', role: 'assistant', text: 'blank id', status: 'complete', toolCallIds: [] },
      ],
    });
    expect(toTranscriptEntries(hostSeeded).map((entry) => entry.id)).toEqual(['m1']);
    expect(renderedState(await mountTranscript(toTranscriptEntries(hostSeeded)))).toBe('none');

    // Proven red first, for the duplicate half.
    const duplicated = [
      { id: 'm1', speaker: 'agent', content: 'first', at: TRANSCRIPT_TIME_UNKNOWN, status: 'complete' },
      { id: 'm1', speaker: 'agent', content: 'duplicate', at: TRANSCRIPT_TIME_UNKNOWN, status: 'complete' },
    ];
    expect(renderedState(await mountTranscript(duplicated))).toBe('error');
  });
});
