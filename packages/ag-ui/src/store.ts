import {
  createAgentRunViewModel,
  ingestAgUiEvent,
  recordAgUiTransportFailure,
  reduceAgUiEvents,
  type AgentRunViewModel,
} from './reducer.js';
import {
  AG_UI_LIMITS,
  boundAgUiValidationIssues,
  safeParseAgUiEventJson,
  type AgUiValidationIssue,
} from './protocol.js';

export type AgentRunListener = (snapshot: AgentRunViewModel) => void;
export type AgentRunUnsubscribe = () => void;

export interface AgentRunStore {
  getSnapshot(): AgentRunViewModel;
  subscribe(listener: AgentRunListener): AgentRunUnsubscribe;
  dispatch(event: unknown): AgentRunViewModel;
  dispatchJson(json: string): AgentRunViewModel;
  dispatchJsonMany?(jsonFrames: Iterable<string>): AgentRunViewModel;
  dispatchMany(events: Iterable<unknown>): AgentRunViewModel;
  failTransport(message: string, code?: string): AgentRunViewModel;
  reset(next?: AgentRunViewModel): AgentRunViewModel;
}

export interface AgentRunStoreOptions {
  readonly initialSnapshot?: AgentRunViewModel;
  /** Listener failures are isolated from protocol reduction and sibling hosts. */
  readonly onListenerError?: (error: unknown) => void;
}

/** Framework-neutral external store suitable for React, Lit, Vue, Svelte, or vanilla hosts. */
export function createAgentRunStore(options: AgentRunStoreOptions = {}): AgentRunStore {
  let snapshot = options.initialSnapshot ?? createAgentRunViewModel();
  const listeners = new Set<AgentRunListener>();
  const notifications: Array<{
    readonly snapshot: AgentRunViewModel;
    readonly listeners: readonly AgentRunListener[];
  }> = [];
  let notifying = false;

  const notify = () => {
    notifications.push({ snapshot, listeners: [...listeners] });
    if (notifying) return;
    notifying = true;
    try {
      for (const notification of notifications) {
        for (const listener of notification.listeners) {
          try {
            listener(notification.snapshot);
          } catch (error) {
            try {
              options.onListenerError?.(error);
            } catch {
              // A diagnostic hook cannot be allowed to corrupt protocol state.
            }
          }
        }
      }
    } finally {
      notifications.length = 0;
      notifying = false;
    }
  };

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispatch(event) {
      snapshot = ingestAgUiEvent(snapshot, event);
      notify();
      return snapshot;
    },
    dispatchJson(json) {
      if (json.length > AG_UI_LIMITS.maxJsonFrameCharacters) {
        const issue: AgUiValidationIssue = {
          code: 'invalid-json',
          message: 'AG-UI JSON frame exceeds its supported size limit.',
          path: [],
        };
        snapshot = {
          ...snapshot,
          validationIssues: boundAgUiValidationIssues([...snapshot.validationIssues, issue]),
          rejectedEventCount: snapshot.rejectedEventCount + 1,
        };
        notify();
        return snapshot;
      }
      const result = safeParseAgUiEventJson(json);
      snapshot = result.success
        ? ingestAgUiEvent(snapshot, result.event)
        : {
            ...snapshot,
            validationIssues: boundAgUiValidationIssues([...snapshot.validationIssues, ...result.issues]),
            rejectedEventCount: snapshot.rejectedEventCount + 1,
          };
      notify();
      return snapshot;
    },
    dispatchJsonMany(jsonFrames) {
      let validEvents: unknown[] = [];
      let inputCount = 0;
      const reduceValidEvents = () => {
        if (validEvents.length === 0) return;
        snapshot = reduceAgUiEvents(snapshot, validEvents);
        validEvents = [];
      };
      const iterator = jsonFrames[Symbol.iterator]();
      let iteratorDone = false;
      let inputLimitExceeded = false;
      try {
        while (inputCount < AG_UI_LIMITS.maxEventBatchSize) {
          const nextFrame = iterator.next();
          if (nextFrame.done === true) {
            iteratorDone = true;
            break;
          }
          inputCount += 1;
          const json = nextFrame.value;
          if (json.length > AG_UI_LIMITS.maxJsonFrameCharacters) {
            reduceValidEvents();
            const issue: AgUiValidationIssue = {
              code: 'invalid-json',
              message: 'AG-UI JSON frame exceeds its supported size limit.',
              path: [],
            };
            snapshot = {
              ...snapshot,
              validationIssues: boundAgUiValidationIssues([...snapshot.validationIssues, issue]),
              rejectedEventCount: snapshot.rejectedEventCount + 1,
            };
            continue;
          }
          const result = safeParseAgUiEventJson(json);
          if (result.success) {
            validEvents.push(result.event);
            if (validEvents.length >= AG_UI_LIMITS.maxCollectionItems) reduceValidEvents();
          }
          else {
            reduceValidEvents();
            snapshot = {
              ...snapshot,
              validationIssues: boundAgUiValidationIssues([...snapshot.validationIssues, ...result.issues]),
              rejectedEventCount: snapshot.rejectedEventCount + 1,
            };
          }
        }
        if (!iteratorDone && inputCount >= AG_UI_LIMITS.maxEventBatchSize) {
          iteratorDone = iterator.next().done === true;
          inputLimitExceeded = !iteratorDone;
        }
      } finally {
        if (!iteratorDone && iterator.return !== undefined) {
          try {
            iterator.return();
          } catch {
            // Iterator disposal cannot be allowed to corrupt protocol state.
          }
        }
      }
      reduceValidEvents();
      if (inputLimitExceeded) {
        const issue: AgUiValidationIssue = {
          code: 'invalid-sequence',
          message: `AG-UI JSON frame batch exceeds its ${AG_UI_LIMITS.maxEventBatchSize}-frame limit.`,
          path: [],
        };
        snapshot = {
          ...snapshot,
          validationIssues: boundAgUiValidationIssues([...snapshot.validationIssues, issue]),
          rejectedEventCount: snapshot.rejectedEventCount + 1,
        };
      }
      notify();
      return snapshot;
    },
    dispatchMany(events) {
      snapshot = reduceAgUiEvents(snapshot, events);
      notify();
      return snapshot;
    },
    failTransport(message, code) {
      snapshot = recordAgUiTransportFailure(snapshot, message, code);
      notify();
      return snapshot;
    },
    reset(next = createAgentRunViewModel()) {
      snapshot = next;
      notify();
      return snapshot;
    },
  };
}

export interface ConsumeAgUiEventsOptions {
  readonly signal?: AbortSignal;
  readonly jsonStrings?: boolean;
  /** Maximum delay before a streaming batch is committed to host subscribers. */
  readonly flushIntervalMs?: number;
  /** Bounds buffered events when a transport can outpace the timer queue. */
  readonly maxBatchSize?: number;
}

export interface ConsumeAgUiEventsResult {
  readonly consumed: number;
  readonly rejected: number;
  readonly aborted: boolean;
  readonly truncated: boolean;
  readonly transportError?: AgentRunViewModel['error'];
  readonly snapshot: AgentRunViewModel;
}

const ABORTED = Symbol('ag-ui-aborted');
const DEFAULT_FLUSH_INTERVAL_MS = 16;
const DEFAULT_MAX_BATCH_SIZE = 256;
const ITERATOR_RETURN_TIMEOUT_MS = 100;

function positiveFinite(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : fallback;
}

function isTerminalEvent(value: unknown, jsonStrings: boolean): boolean {
  let candidate = value;
  if (jsonStrings && typeof value === 'string') {
    try {
      candidate = JSON.parse(value) as unknown;
    } catch {
      return false;
    }
  }
  if (typeof candidate !== 'object' || candidate === null) return false;
  const type = (candidate as { readonly type?: unknown }).type;
  return type === 'RUN_FINISHED' || type === 'RUN_ERROR';
}

function nextOrAbort(
  iterator: AsyncIterator<unknown>,
  signal: AbortSignal | undefined,
): Promise<IteratorResult<unknown> | typeof ABORTED> {
  if (signal?.aborted === true) return Promise.resolve(ABORTED);
  if (signal === undefined) return iterator.next();
  return new Promise((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      resolve(ABORTED);
    };
    signal.addEventListener('abort', onAbort, { once: true });
    iterator.next().then(
      (result) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        resolve(result);
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

async function closeAsyncIterator(iterator: AsyncIterator<unknown>): Promise<void> {
  if (iterator.return === undefined) return;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.resolve(iterator.return()).then(() => undefined),
      new Promise<void>((resolve) => {
        timeout = setTimeout(resolve, ITERATOR_RETURN_TIMEOUT_MS);
      }),
    ]);
  } catch {
    // Cancellation remains best-effort for non-conforming transports.
  } finally {
    if (timeout !== undefined) clearTimeout(timeout);
  }
}

/**
 * Bridges transports without importing @ag-ui/client: fetch, SSE decoders,
 * WebSockets, workers, and SDK clients can all expose an AsyncIterable.
 */
export async function consumeAgUiEvents(
  source: AsyncIterable<unknown>,
  store: AgentRunStore,
  options: ConsumeAgUiEventsOptions = {},
): Promise<ConsumeAgUiEventsResult> {
  let consumed = 0;
  const rejectedBefore = store.getSnapshot().rejectedEventCount;
  const iterator = source[Symbol.asyncIterator]();
  let aborted = options.signal?.aborted === true;
  let completed = false;
  let transportError: AgentRunViewModel['error'];
  let pending: unknown[] = [];
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  const flushIntervalMs = positiveFinite(options.flushIntervalMs, DEFAULT_FLUSH_INTERVAL_MS);
  const maxBatchSize = Math.min(
    AG_UI_LIMITS.maxCollectionItems,
    Math.max(1, Math.floor(positiveFinite(options.maxBatchSize, DEFAULT_MAX_BATCH_SIZE))),
  );
  const flush = () => {
    if (flushTimer !== undefined) {
      clearTimeout(flushTimer);
      flushTimer = undefined;
    }
    if (pending.length === 0) return;
    const batch = pending;
    pending = [];
    if (options.jsonStrings === true) {
      const frames: string[] = [];
      const flushFrames = () => {
        if (frames.length === 0) return;
        const batchFrames = frames.splice(0);
        if (store.dispatchJsonMany !== undefined) store.dispatchJsonMany(batchFrames);
        else for (const frame of batchFrames) store.dispatchJson(frame);
      };
      for (const value of batch) {
        if (typeof value === 'string') frames.push(value);
        else {
          flushFrames();
          store.dispatch(value);
        }
      }
      flushFrames();
      return;
    }
    store.dispatchMany(batch);
  };
  const scheduleFlush = () => {
    if (flushTimer !== undefined) return;
    flushTimer = setTimeout(flush, flushIntervalMs);
  };
  try {
    while (!aborted) {
      const result = await nextOrAbort(iterator, options.signal);
      if (result === ABORTED) {
        aborted = true;
        flush();
        transportError = store.failTransport(
          'AG-UI transport was aborted.',
          'AG_UI_TRANSPORT_ABORTED',
        ).error;
        break;
      }
      if (result.done === true) {
        completed = true;
        flush();
        break;
      }
      const value = result.value;
      pending.push(value);
      consumed += 1;
      if (pending.length >= maxBatchSize || isTerminalEvent(value, options.jsonStrings === true)) flush();
      else scheduleFlush();
    }
  } catch (error) {
    flush();
    const message = error instanceof Error ? error.message : 'AG-UI transport failed.';
    const before = store.getSnapshot();
    const failed = store.failTransport(message);
    if (failed !== before) transportError = failed.error;
  } finally {
    if (!completed) await closeAsyncIterator(iterator);
  }
  let snapshot = store.getSnapshot();
  const truncated = completed && snapshot.status === 'running';
  if (truncated) {
    snapshot = store.failTransport(
      'AG-UI transport ended before RUN_FINISHED or RUN_ERROR.',
      'AG_UI_TRANSPORT_TRUNCATED',
    );
    transportError = snapshot.error;
  }
  return {
    consumed,
    rejected: snapshot.rejectedEventCount - rejectedBefore,
    aborted,
    truncated,
    ...(transportError === undefined ? {} : { transportError }),
    snapshot,
  };
}

export type AgentRunSelector<T> = (snapshot: AgentRunViewModel) => T;

/** Selector subscription with Object.is equality and no framework runtime. */
export function subscribeAgentRunSelector<T>(
  store: AgentRunStore,
  selector: AgentRunSelector<T>,
  listener: (selection: T, snapshot: AgentRunViewModel) => void,
  equals: (left: T, right: T) => boolean = Object.is,
): AgentRunUnsubscribe {
  let previous = selector(store.getSnapshot());
  return store.subscribe((snapshot) => {
    const next = selector(snapshot);
    if (equals(previous, next)) return;
    previous = next;
    listener(next, snapshot);
  });
}
