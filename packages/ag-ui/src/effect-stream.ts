import { Effect } from 'effect';
import { consumeAgUiEvents, type AgentRunStore, type ConsumeAgUiEventsOptions } from './store.js';
import { readSseResponse } from './transport/sse.js';

/** The application owns the HTTP request. Interrupting the fiber cancels the response reader. */
export function consumeEffectStream(
  response: Response,
  store: AgentRunStore,
  options: Pick<ConsumeAgUiEventsOptions, 'flushIntervalMs' | 'maxBatchSize'> = {},
) {
  return Effect.tryPromise(signal =>
    consumeAgUiEvents(readSseResponse(response, signal), store, { ...options, signal, jsonStrings: true }),
  );
}

export { AgUiRunSessionError, openEffectRunSession } from './run-session.js';
export type { AgUiReplayConnection, AgUiReplayResult, AgUiRunIdentity, EffectRunSession } from './run-session.js';
