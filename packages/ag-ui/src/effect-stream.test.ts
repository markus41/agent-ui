import { Effect } from 'effect';
import { expect, it } from 'vitest';
import { consumeEffectStream } from './effect-stream.js';
import { toTimelineEntries } from './projections.js';
import { createAgentRunStore } from './store.js';

it('keeps ordered tool parts, subagent attribution and partial text in a cancelled 1.0 run', async () => {
  const identity = { threadId: 'thread', runId: 'run' };
  const content = [
    { type: 'text', text: 'Found a record.' },
    { type: 'document', source: { type: 'file', value: 'record-1', mimeType: 'text/plain' } },
    { type: 'text', text: ' Still reviewing.' },
  ];
  const frames = [
    { type: 'RUN_STARTED', ...identity },
    { type: 'SUBAGENT_STARTED', subagentRunId: 'reviewer', name: 'Reviewer' },
    { type: 'TEXT_MESSAGE_START', messageId: 'answer', subagentRunId: 'reviewer' },
    { type: 'TEXT_MESSAGE_CONTENT', messageId: 'answer', delta: 'Checking records…' },
    { type: 'TEXT_MESSAGE_END', messageId: 'answer' },
    { type: 'TOOL_CALL_START', toolCallId: 'lookup', toolCallName: 'Load record', subagentRunId: 'reviewer' },
    { type: 'TOOL_CALL_ARGS', toolCallId: 'lookup', delta: '{}' },
    { type: 'TOOL_CALL_END', toolCallId: 'lookup' },
    { type: 'TOOL_CALL_RESULT', toolCallId: 'lookup', messageId: 'result', content },
    { type: 'SUBAGENT_FINISHED', subagentRunId: 'reviewer', outcome: { type: 'suspended', interruptIds: ['review'] } },
    { type: 'RUN_FINISHED', ...identity, outcome: { type: 'cancelled' } },
  ];
  const response = new Response(frames.map(frame => `data: ${JSON.stringify(frame)}\n\n`).join(''));
  const store = createAgentRunStore();
  const { snapshot, rejected, truncated } = await Effect.runPromise(consumeEffectStream(response, store));

  expect(rejected).toBe(0);
  expect(truncated).toBe(false);
  expect(snapshot).toMatchObject({
    status: 'cancelled',
    messages: [
      { id: 'answer', text: 'Checking records…', subagentRunId: 'reviewer' },
      { id: 'result', content },
    ],
    toolCalls: [{ id: 'lookup', subagentRunId: 'reviewer', result: 'Found a record. Still reviewing.', resultParts: content }],
    subagents: [{ id: 'reviewer', name: 'Reviewer', status: 'suspended', interruptIds: ['review'] }],
  });
  expect(toTimelineEntries(snapshot).at(-1)).toMatchObject({ title: 'Run cancelled', tone: 'neutral' });
});
