import { Data, Effect } from 'effect';
import { AG_UI_LIMITS, safeParseAgUiEventJson } from './protocol.js';
import { reduceAgUiEvent, type AgentRunStatus } from './reducer.js';
import type { AgentRunStore } from './store.js';
import { MAX_SSE_EVENT_ID_LENGTH, readSseReplayResponse } from './transport/sse.js';

export type AgUiRunIdentity = { readonly threadId: string; readonly runId: string };

export type AgUiReplayConnection = AgUiRunIdentity & {
  readonly response: Response;
  readonly replay: { readonly kind: 'full' } | { readonly kind: 'suffix'; readonly after: string };
};

export type AgUiReplayResult =
  | { readonly kind: 'finished'; readonly status: Exclude<AgentRunStatus, 'idle' | 'running'> }
  | { readonly kind: 'disconnected' }
  | { readonly kind: 'superseded' }
  | { readonly kind: 'invalid'; readonly message: string };

export type EffectRunSession = {
  readonly connect: (connection: AgUiReplayConnection) => Effect.Effect<AgUiReplayResult>;
  readonly disconnect: Effect.Effect<void>;
  readonly lastEventId: () => string | undefined;
};

export class AgUiRunSessionError extends Data.TaggedError('AgUiRunSessionError')<{
  readonly message: string;
}> {}

type Reader = {
  readonly controller: AbortController;
  readonly replay: AgUiReplayConnection['replay'];
  readonly prefixLength: number;
  prefixIndex: number;
};

type Frame = { readonly data: string; readonly id?: string };
const maxReplayCharacters = 8 * AG_UI_LIMITS.maxJsonFrameCharacters;
const disconnected = { kind: 'disconnected' } as const;
const superseded = { kind: 'superseded' } as const;

function invalid(message: string): AgUiReplayResult {
  return { kind: 'invalid', message };
}

function sameRun(expected: AgUiRunIdentity, actual: AgUiRunIdentity) {
  return expected.threadId === actual.threadId && expected.runId === actual.runId;
}

function eventId(frame: Frame) {
  const { id } = frame;
  return id !== undefined && id.length <= MAX_SSE_EVENT_ID_LENGTH && /^[!-~]+$/u.test(id) ? id : undefined;
}

/** A single host-owned run with one active reader and a bounded journal for replay. */
export function openEffectRunSession(store: AgentRunStore, identity: AgUiRunIdentity) {
  return Effect.acquireRelease(
    Effect.try({
      try: () => createSession(store, { ...identity }),
      catch: cause => cause instanceof AgUiRunSessionError
        ? cause
        : new AgUiRunSessionError({ message: 'Unable to open AG-UI run session.' }),
    }),
    session => Effect.sync(session.close),
  ).pipe(Effect.map(({ session }) => session));
}

function createSession(store: AgentRunStore, identity: AgUiRunIdentity) {
  let snapshot = store.getSnapshot();
  if (!identity.threadId || !identity.runId || snapshot.status === 'running') {
    throw new AgUiRunSessionError({ message: 'A run session requires an identity and a store without an active run.' });
  }

  const journal: Frame[] = [];
  const byId = new Map<string, string>();
  let characters = 0;
  let lastId: string | undefined;
  let allFramesIdentified = true;
  let active: Reader | undefined;
  let finished = false;
  let closed = false;

  function lastEventId() {
    return allFramesIdentified && !finished && !closed ? lastId : undefined;
  }

  function stop(reason: 'disconnected' | 'superseded') {
    const reader = active;
    active = undefined;
    reader?.controller.abort(reason);
  }

  function admission(connection: AgUiReplayConnection) {
    if (closed || finished) return 'The AG-UI run session is closed.';
    if (!sameRun(identity, connection)) return 'The response identity does not match the run session.';
    if (snapshot !== store.getSnapshot()) return 'The run store changed outside this session.';
    const cursor = lastEventId();
    if (connection.replay.kind === 'suffix' && (cursor === undefined || connection.replay.after !== cursor)) {
      return 'Suffix replay requires the current explicit event ID.';
    }
    if (!connection.response.ok || !connection.response.body || connection.response.body.locked || connection.response.bodyUsed) {
      return 'The supplied response has no readable successful SSE body.';
    }
    return undefined;
  }

  function commit(frame: Frame, id: string | undefined): AgUiReplayResult | undefined {
    const parsed = safeParseAgUiEventJson(frame.data);
    if (!parsed.success) return invalid('Invalid AG-UI SSE payload.');
    const event = parsed.event;
    if ((event.type === 'RUN_STARTED' || event.type === 'RUN_FINISHED') && !sameRun(identity, event)) {
      return invalid('The stream contains a different run identity.');
    }
    const first = journal.length === 0;
    if (first !== (event.type === 'RUN_STARTED')) return invalid('Expected one RUN_STARTED at the beginning of the run.');
    const length = frame.data.length + (id?.length ?? 0);
    if (characters + length > maxReplayCharacters || journal.length >= AG_UI_LIMITS.maxEventBatchSize) {
      return invalid('The run exceeds the supported replay history limit.');
    }

    const next = reduceAgUiEvent(snapshot, event);
    if (first && next.status !== 'running') return invalid('RUN_STARTED did not initialize the run.');
    journal.push({ data: frame.data, ...(id === undefined ? {} : { id }) });
    characters += length;
    if (id === undefined) allFramesIdentified = false;
    else byId.set(id, frame.data);
    lastId = id;
    snapshot = next;
    const status = next.status;
    finished = status !== 'idle' && status !== 'running';
    store.reset(snapshot);
    return status === 'idle' || status === 'running' ? undefined : { kind: 'finished', status };
  }

  function accept(reader: Reader, frame: Frame): AgUiReplayResult | undefined {
    if (snapshot !== store.getSnapshot()) return invalid('The run store changed outside this session.');
    const id = eventId(frame);
    if (reader.prefixIndex < reader.prefixLength) {
      const expected = journal[reader.prefixIndex];
      if (frame.data !== expected?.data || id !== expected.id) return invalid('Full replay diverged from the accepted stream.');
      reader.prefixIndex += 1;
      return undefined;
    }
    if (reader.replay.kind === 'suffix' && id === undefined) return invalid('Suffix replay requires an explicit ID on every event.');
    const prior = id === undefined ? undefined : byId.get(id);
    if (prior !== undefined) return prior === frame.data ? undefined : invalid('An SSE event ID was reused for a different payload.');
    return commit(frame, id);
  }

  async function consume(response: Response, reader: Reader, signal: AbortSignal) {
    try {
      for await (const frame of readSseReplayResponse(response, signal)) {
        if (active !== reader || signal.aborted) break;
        const result = accept(reader, frame);
        if (result !== undefined) return result;
      }
      return reader.controller.signal.reason === 'superseded' ? superseded : disconnected;
    } catch {
      return reader.controller.signal.reason === 'superseded' ? superseded : disconnected;
    } finally {
      if (active === reader) active = undefined;
    }
  }

  const session: EffectRunSession = {
    connect: connection => Effect.promise(signal => {
      const problem = admission(connection);
      if (problem !== undefined) return Promise.resolve(invalid(problem));
      const previous = active;
      const { replay } = connection;
      const reader: Reader = {
        controller: new AbortController(),
        replay,
        prefixLength: replay.kind === 'full' ? journal.length : 0,
        prefixIndex: 0,
      };
      active = reader;
      previous?.controller.abort('superseded');
      return consume(connection.response, reader, AbortSignal.any([signal, reader.controller.signal]));
    }),
    disconnect: Effect.sync(() => stop('disconnected')),
    lastEventId,
  };
  return {
    session,
    close() {
      closed = true;
      stop('disconnected');
      journal.length = 0;
      byId.clear();
    },
  };
}
