import { readSseResponse, safeParseAgUiEventJson, type AgUiEvent } from '../../packages/ag-ui/dist/index.js';
import type { CharacterId } from '../lib/conversation-scenes.mts';

export type ConversationMessage = { role: 'user' | 'assistant'; content: string };
export type ConversationMode = 'live' | 'sample';
export type TurnRequest = { cast: CharacterId; prompt: string; component: string | null; runId: string };

const endpoint = './api/chat';
const maxMessages = 14;
const maxLegacyFrame = 16_384;

export async function conversationMode(): Promise<ConversationMode> {
  if (location.protocol === 'file:') return 'sample';
  try {
    const response = await fetch(endpoint, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return 'sample';
    const capability: unknown = await response.json();
    return capability && typeof capability === 'object' && 'live' in capability && capability.live === true
      ? 'live' : 'sample';
  } catch {
    return 'sample';
  }
}

async function* ndjson(body: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const reader = body.getReader();
  const decode = new TextDecoder();
  let remainder = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      const lines = (remainder + decode.decode(value, { stream: true })).split('\n');
      remainder = lines.pop() ?? '';
      if (remainder.length > maxLegacyFrame) throw new Error('Reply frame is too large.');
      for (const line of lines) if (line.trim()) yield line;
    }
    const tail = remainder + decode.decode();
    if (tail.trim()) yield tail;
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

function parseLegacy(raw: string): unknown {
  if (raw.length > maxLegacyFrame) throw new Error('Reply frame is too large.');
  return JSON.parse(raw);
}

function translateLegacy(event: unknown, run: { threadId: string; runId: string }): AgUiEvent {
  if (!event || typeof event !== 'object' || !('type' in event)) throw new Error('Invalid reply frame.');
  switch (event.type) {
    case 'text':
      if ('value' in event && typeof event.value === 'string') {
        return { type: 'TEXT_MESSAGE_CHUNK', messageId: 'reply', role: 'assistant', delta: event.value };
      }
      break;
    case 'component':
      if ('name' in event && typeof event.name === 'string') {
        return { type: 'CUSTOM', name: 'conversation.component', value: event.name };
      }
      break;
    case 'done': return { type: 'RUN_FINISHED', ...run, outcome: { type: 'success' } };
    case 'error': return { type: 'RUN_ERROR', message: 'Live reply disconnected.' };
  }
  throw new Error('Invalid reply frame.');
}

async function* legacyEvents(body: ReadableStream<Uint8Array>, turn: TurnRequest, signal: AbortSignal) {
  const run = { threadId: turn.cast, runId: turn.runId };
  yield { type: 'RUN_STARTED', ...run } satisfies AgUiEvent;
  for await (const line of ndjson(body, signal)) yield translateLegacy(parseLegacy(line), run);
}

async function* agUiEvents(response: Response, signal: AbortSignal) {
  for await (const payload of readSseResponse(response, signal)) {
    const parsed = safeParseAgUiEventJson(payload);
    if (!parsed.success) throw new Error('Invalid AG-UI reply frame.');
    yield parsed.event;
  }
}

export function createLiveConversation() {
  const histories = new Map<CharacterId, ConversationMessage[]>();

  async function* ask(turn: TurnRequest, signal: AbortSignal) {
    const history = histories.get(turn.cast) ?? [];
    const user: ConversationMessage = { role: 'user', content: turn.prompt };
    const messages = [...history, user].slice(-maxMessages);
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream, application/x-ndjson' },
      body: JSON.stringify({ cast: turn.cast, component: turn.component, messages }),
      signal,
    });
    if (!response.ok || !response.body) throw new Error('Live chat could not start.');
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('text/event-stream')) yield* agUiEvents(response, signal);
    else yield* legacyEvents(response.body, turn, signal);
  }

  function remember(turn: TurnRequest, answer: string) {
    const history = histories.get(turn.cast) ?? [];
    const exchange: ConversationMessage[] = [{ role: 'user', content: turn.prompt },
      { role: 'assistant', content: answer.slice(0, 1600) }];
    histories.set(turn.cast, [...history, ...exchange].slice(-maxMessages));
  }

  return { ask, remember };
}
