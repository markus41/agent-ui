import type { AgUiEvent } from '../../packages/ag-ui/dist/index.js';
import toolFixture from '../../fixtures/ag-ui/tool-call-success.json' with { type: 'json' };
import { characters, sceneFor, type CharacterId } from '../lib/conversation-scenes.mts';

export const sampleTool = 'lookup_catalog_example';

type Sample = { cast: CharacterId; entry?: string; runId: string };

function matchText({ cast, entry }: Sample) {
  if (!entry) return characters[cast].retry;
  return sceneFor(cast, entry)?.line ?? `I found the **${entry}** catalog example.`;
}

function* sampleEvents(sample: Sample): Generator<AgUiEvent> {
  const { cast, entry, runId } = sample;
  const run = { threadId: cast, runId };
  yield { type: 'RUN_STARTED', ...run };
  yield { type: 'TEXT_MESSAGE_START', messageId: 'reply', role: 'assistant' };
  yield { type: 'TEXT_MESSAGE_CONTENT', messageId: 'reply', delta: matchText(sample) };
  yield { type: 'TEXT_MESSAGE_END', messageId: 'reply' };
  if (entry) yield* catalogEvents(entry);
  yield { type: 'RUN_FINISHED', ...run, outcome: { type: 'success' } };
}

// The catalog lookup is a read-only fixture. The tool's arguments and result
// follow the package's success fixture so this exercises its real reducer.
function* catalogEvents(entry: string): Generator<AgUiEvent> {
  for (const event of toolFixture.events) {
    const toolCallId = 'catalog-example';
    switch (event.type) {
      case 'TOOL_CALL_START':
        yield { type: event.type, toolCallId, toolCallName: sampleTool, parentMessageId: 'reply', timestamp: 10 };
        break;
      case 'TOOL_CALL_ARGS':
        yield { type: event.type, toolCallId, delta: JSON.stringify({ component: entry }) };
        break;
      case 'TOOL_CALL_END':
        yield { type: event.type, toolCallId, timestamp: 250 };
        break;
      case 'TOOL_CALL_RESULT':
        yield { type: event.type, toolCallId, messageId: 'lookup-result', content: JSON.stringify({ component: entry, source: 'Sample catalog' }) };
        break;
    }
  }
  yield { type: 'TEXT_MESSAGE_START', messageId: 'example', role: 'assistant' };
  yield { type: 'TEXT_MESSAGE_CONTENT', messageId: 'example', delta: 'Use this selection to open the example again.\n\n```json\n' };
  yield { type: 'TEXT_MESSAGE_CONTENT', messageId: 'example', delta: JSON.stringify({ entry }, null, 2) };
  yield { type: 'TEXT_MESSAGE_CONTENT', messageId: 'example', delta: '\n```\n' };
  yield { type: 'TEXT_MESSAGE_END', messageId: 'example' };
  yield { type: 'CUSTOM', name: 'conversation.component', value: entry };
}

function afterInterval(signal: AbortSignal) {
  signal.throwIfAborted();
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, 120);
    function abort() {
      window.clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', abort, { once: true });
  });
}

export async function* sampleConversation(sample: Sample, signal: AbortSignal) {
  for (const event of sampleEvents(sample)) {
    if (event.type !== 'RUN_STARTED') await afterInterval(signal);
    yield event;
  }
}
