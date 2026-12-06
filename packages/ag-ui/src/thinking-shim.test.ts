import { describe, expect, it } from 'vitest';
import { createAgentRunViewModel, reduceAgUiEvents, type AgentRunViewModel } from './reducer.js';
import {
  DEPRECATED_THINKING_EVENT_TYPES,
  LEGACY_THINKING_PHASE_ID,
  isDeprecatedThinkingEvent,
  legacyThinkingMessageId,
  shimThinkingEvent,
} from './thinking-shim.js';
import { selectReasoning } from './selectors.js';

const RUN_STARTED = { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' } as const;
const RUN_FINISHED = {
  type: 'RUN_FINISHED',
  threadId: 'thread',
  runId: 'run',
  outcome: { type: 'success' },
} as const;

const THINKING_STREAM = [
  RUN_STARTED,
  { type: 'THINKING_START', title: 'Planning' },
  { type: 'THINKING_TEXT_MESSAGE_START' },
  { type: 'THINKING_TEXT_MESSAGE_CONTENT', delta: 'Checking ' },
  { type: 'THINKING_TEXT_MESSAGE_CONTENT', delta: 'the balance.' },
  { type: 'THINKING_TEXT_MESSAGE_END' },
  { type: 'THINKING_END' },
  RUN_FINISHED,
];

const REASONING_TWIN = [
  RUN_STARTED,
  { type: 'REASONING_START', messageId: LEGACY_THINKING_PHASE_ID },
  { type: 'REASONING_MESSAGE_START', messageId: legacyThinkingMessageId('run'), role: 'reasoning' },
  {
    type: 'REASONING_MESSAGE_CONTENT',
    messageId: legacyThinkingMessageId('run'),
    delta: 'Checking ',
  },
  {
    type: 'REASONING_MESSAGE_CONTENT',
    messageId: legacyThinkingMessageId('run'),
    delta: 'the balance.',
  },
  { type: 'REASONING_MESSAGE_END', messageId: legacyThinkingMessageId('run') },
  { type: 'REASONING_END', messageId: LEGACY_THINKING_PHASE_ID },
  RUN_FINISHED,
];

/** The shim counter is the one field the two vocabularies are allowed to differ on. */
function withoutShimCount(snapshot: AgentRunViewModel) {
  return { ...snapshot, shimmedThinkingEventCount: 0 };
}

describe('deprecated THINKING_ shim', () => {
  it('names the five deprecated events', () => {
    expect(DEPRECATED_THINKING_EVENT_TYPES).toHaveLength(5);
    expect(isDeprecatedThinkingEvent({ type: 'THINKING_START' })).toBe(true);
    expect(isDeprecatedThinkingEvent({ type: 'REASONING_START', messageId: 'r1' })).toBe(false);
  });

  it('rewrites each deprecated event onto its reasoning equivalent', () => {
    const context = { runId: 'run', activeReasoningMessageId: 'legacy-thinking:run' };
    expect(shimThinkingEvent({ type: 'THINKING_START', title: 'Planning' }, context)).toEqual({
      type: 'REASONING_START',
      messageId: LEGACY_THINKING_PHASE_ID,
    });
    expect(shimThinkingEvent({ type: 'THINKING_TEXT_MESSAGE_START', timestamp: 7 }, context)).toEqual(
      {
        type: 'REASONING_MESSAGE_START',
        messageId: 'legacy-thinking:run',
        role: 'reasoning',
        timestamp: 7,
      },
    );
    expect(
      shimThinkingEvent({ type: 'THINKING_TEXT_MESSAGE_CONTENT', delta: 'x' }, context),
    ).toEqual({
      type: 'REASONING_MESSAGE_CONTENT',
      messageId: 'legacy-thinking:run',
      delta: 'x',
    });
    expect(shimThinkingEvent({ type: 'THINKING_TEXT_MESSAGE_END' }, context)).toEqual({
      type: 'REASONING_MESSAGE_END',
      messageId: 'legacy-thinking:run',
    });
    expect(shimThinkingEvent({ type: 'THINKING_END' }, context)).toEqual({
      type: 'REASONING_END',
      messageId: LEGACY_THINKING_PHASE_ID,
    });
  });

  it('falls back to a run-derived identifier when no stream is open', () => {
    expect(shimThinkingEvent({ type: 'THINKING_TEXT_MESSAGE_END' }, {})).toEqual({
      type: 'REASONING_MESSAGE_END',
      messageId: 'legacy-thinking:unknown',
    });
  });

  it('reduces a thinking stream and its reasoning twin to the same snapshot', () => {
    const thinking = reduceAgUiEvents(createAgentRunViewModel(), THINKING_STREAM);
    const reasoning = reduceAgUiEvents(createAgentRunViewModel(), REASONING_TWIN);
    expect(withoutShimCount(thinking)).toEqual(withoutShimCount(reasoning));
    expect(thinking.validationIssues).toEqual([]);
    expect(selectReasoning(thinking)).toEqual([
      { id: 'legacy-thinking:run', summary: 'Checking the balance.', status: 'complete' },
    ]);
  });

  it('counts the shimmed frames and leaves a native reasoning stream at zero', () => {
    expect(reduceAgUiEvents(createAgentRunViewModel(), THINKING_STREAM).shimmedThinkingEventCount).toBe(5);
    expect(reduceAgUiEvents(createAgentRunViewModel(), REASONING_TWIN).shimmedThinkingEventCount).toBe(0);
  });

  it('clears streamMode when a shimmed stream completes, as every other end handler does', () => {
    // Hand-written oracle, not a regenerated fixture: the removed thinking path
    // left streamMode 'explicit' on an entry it had already marked complete,
    // disagreeing with TEXT_MESSAGE_END, TOOL_CALL_END and finalizeReasoning.
    // The one reasoning path clears it; UPGRADING.md discloses the difference.
    const thinking = reduceAgUiEvents(createAgentRunViewModel(), THINKING_STREAM);
    const reasoning = reduceAgUiEvents(createAgentRunViewModel(), REASONING_TWIN);
    expect(thinking.reasoning[0]?.status).toBe('complete');
    expect(thinking.reasoning[0]?.streamMode).toBeUndefined();
    expect(reasoning.reasoning[0]?.streamMode).toBeUndefined();
    // The field still describes a stream in progress, so it is not simply gone.
    const midStream = reduceAgUiEvents(createAgentRunViewModel(), THINKING_STREAM.slice(0, 4));
    expect(midStream.reasoning[0]).toMatchObject({ status: 'streaming', streamMode: 'explicit' });
  });

  it('records a sequence issue for a thinking phase closed twice, without corrupting state', () => {
    const snapshot = reduceAgUiEvents(createAgentRunViewModel(), [
      ...THINKING_STREAM.slice(0, 7),
      { type: 'THINKING_END' },
    ]);
    expect(snapshot.reasoningPhaseId).toBeUndefined();
    expect(snapshot.shimmedThinkingEventCount).toBe(6);
    expect(snapshot.validationIssues).toEqual([
      expect.objectContaining({ code: 'invalid-sequence', eventType: 'REASONING_END' }),
    ]);
  });
});
