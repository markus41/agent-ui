import { AG_UI_LIMITS } from '../protocol.js';

/** Decode SSE framing while leaving payload validation and reconnection to the caller. */
const LINE_FEED = 0x0a;
const CARRIAGE_RETURN = 0x0d;
const BYTE_ORDER_MARK = '\uFEFF';

export const MAX_SSE_EVENT_ID_LENGTH = 512;

type SseFrame = { readonly data: string; readonly id?: string };

interface LineEnd {
  readonly index: number;
  readonly width: number;
}

/**
 * Locates the first line terminator, treating CR, LF and CRLF alike.
 *
 * Returns `undefined` for a trailing CR: it may be the first half of a CRLF
 * split across two chunks, and resolving it early would emit a phantom blank
 * line — dispatching a frame the server has not finished sending.
 */
function findLineEnd(text: string): LineEnd | undefined {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === LINE_FEED) return { index, width: 1 };
    if (code === CARRIAGE_RETURN) {
      if (index + 1 === text.length) return undefined;
      return { index, width: text.charCodeAt(index + 1) === LINE_FEED ? 2 : 1 };
    }
  }
  return undefined;
}

/**
 * Decodes a chunked `text/event-stream` into one payload string per event.
 *
 * The transport-neutral half of this module: anything that can produce text
 * chunks — `fetch`, a WebSocket, a worker port, a test fixture, a client SDK
 * in another language — becomes an AG-UI source by passing through here.
 *
 * The frame grammar, exactly the part of the WHATWG event-stream rules this
 * seam needs: lines end with CR, LF or CRLF; a blank line dispatches; `data:`
 * values concatenate with LF; one optional space after the colon is stripped;
 * a line whose field name is not `data` is ignored, which is also what makes a
 * comment line a comment (its field name is empty); and a frame carrying no
 * `data:` field dispatches nothing. A stream that ends without a terminating
 * blank line still dispatches its last frame.
 *
 * @throws Error when an unterminated line, or one frame's accumulated payload,
 * exceeds `AG_UI_LIMITS.maxJsonFrameCharacters`. A server that never sends a
 * delimiter must not be able to grow the buffer without bound; throwing is
 * right where truncating would hand the reducer a corrupt half-frame that
 * reads as a protocol error rather than a transport one.
 */
export async function* decodeSseFrames(
  chunks: AsyncIterable<string>,
): AsyncGenerator<string, void, undefined> {
  for await (const frame of decodeFrames(chunks, true)) yield frame.data;
}

async function* decodeFrames(
  chunks: AsyncIterable<string>,
  flushTrailing: boolean,
): AsyncGenerator<SseFrame, void, undefined> {
  let data: string[] = [];
  let dataLength = 0;
  let explicitId: string | undefined;

  const takeLine = (line: string): SseFrame | undefined => {
    if (line === '') {
      const id = explicitId;
      explicitId = undefined;
      if (data.length === 0) return undefined;
      const payload = data.join('\n');
      data = [];
      dataLength = 0;
      return { data: payload, ...(id === undefined ? {} : { id }) };
    }
    const colon = line.indexOf(':');
    const field = colon === -1 ? line : line.slice(0, colon);
    const raw = colon === -1 ? '' : line.slice(colon + 1);
    const value = raw.startsWith(' ') ? raw.slice(1) : raw;
    if (field === 'id' && !value.includes('\0')) explicitId = value;
    if (field !== 'data') return undefined;
    dataLength += value.length + 1;
    if (dataLength > AG_UI_LIMITS.maxJsonFrameCharacters) {
      throw new Error('AG-UI SSE frame exceeds its supported size limit.');
    }
    data.push(value);
    return undefined;
  };

  for await (const line of readLines(chunks, flushTrailing)) {
    const frame = takeLine(line);
    if (frame !== undefined) yield frame;
  }
}

function* completeLines(buffer: string, strict: boolean): Generator<string, string, undefined> {
  for (;;) {
    const end = findLineEnd(buffer);
    if (end === undefined) return buffer;
    if (strict && end.index > AG_UI_LIMITS.maxJsonFrameCharacters) {
      throw new Error('AG-UI SSE line exceeds its supported size limit.');
    }
    yield buffer.slice(0, end.index);
    buffer = buffer.slice(end.index + end.width);
  }
}

async function* readLines(chunks: AsyncIterable<string>, flushTrailing: boolean) {
  let buffer = '';
  let started = false;
  for await (const chunk of chunks) {
    buffer += chunk;
    if (!started && buffer.length > 0) {
      started = true;
      if (buffer.startsWith(BYTE_ORDER_MARK)) buffer = buffer.slice(BYTE_ORDER_MARK.length);
    }
    buffer = yield* completeLines(buffer, !flushTrailing);
    if (buffer.length > AG_UI_LIMITS.maxJsonFrameCharacters) {
      throw new Error('AG-UI SSE line exceeds its supported size limit without a terminator.');
    }
  }

  // A deferred trailing CR becomes a terminator once the stream is over.
  if (buffer.endsWith('\r')) yield buffer.slice(0, -1);
  else if (flushTrailing && buffer.length > 0) yield buffer;
  if (flushTrailing) yield '';
}

/** Reads a byte stream as text, keeping multi-byte sequences whole across chunks. */
async function* readTextChunks(
  reader: ReadableStreamDefaultReader<Uint8Array>,
): AsyncGenerator<string, void, undefined> {
  const decoder = new TextDecoder();
  for (;;) {
    const { value, done } = await reader.read();
    if (done === true) {
      const rest = decoder.decode();
      if (rest.length > 0) yield rest;
      return;
    }
    if (value === undefined) continue;
    const text = decoder.decode(value, { stream: true });
    if (text.length > 0) yield text;
  }
}

function isAbort(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { readonly name?: unknown }).name === 'AbortError'
  );
}

/**
 * Reads an AG-UI event-stream response and yields one JSON payload per event.
 *
 * The whole wire-format step, so the host writes its own request — an ordinary
 * `Accept: text/event-stream` GET carrying its own headers and `AbortSignal` —
 * and then nothing else between that response and the store:
 *
 * ```ts
 * const response = await requestTheStream(url, signal); // the host's call
 * await consumeAgUiEvents(readSseResponse(response), store, {
 *   jsonStrings: true,
 *   signal,
 * });
 * ```
 *
 * A non-2xx or bodiless response throws, which `consumeAgUiEvents` records as
 * a transport failure. An aborted request errors the body stream; that ends
 * the iterable rather than throwing, so a caller passing the same signal to
 * `consumeAgUiEvents` gets that function's own `AG_UI_TRANSPORT_ABORTED`
 * result instead of whatever wording its `fetch` implementation chose.
 */
export async function* readSseResponse(
  response: Response,
  signal?: AbortSignal,
): AsyncGenerator<string, void, undefined> {
  for await (const frame of readFrames(response, signal, true)) yield frame.data;
}

/** Reconnect requires complete frames and only trusts IDs explicitly carried by that frame. */
export function readSseReplayResponse(response: Response, signal: AbortSignal) {
  return readFrames(response, signal, false);
}

async function* readFrames(
  response: Response,
  signal: AbortSignal | undefined,
  flushTrailing: boolean,
): AsyncGenerator<SseFrame, void, undefined> {
  if (!response.ok) {
    throw new Error(
      `AG-UI SSE response failed with ${String(response.status)} ${response.statusText}.`,
    );
  }
  if (response.body === null) throw new Error('AG-UI SSE response carried no body.');
  const reader = response.body.getReader();
  const cancel = () => reader.cancel().catch(() => undefined);
  if (signal?.aborted) void cancel();
  else signal?.addEventListener("abort", cancel, { once: true });
  try {
    yield* decodeFrames(readTextChunks(reader), flushTrailing);
  } catch (error) {
    if (!isAbort(error)) throw error;
  } finally {
    signal?.removeEventListener("abort", cancel);
    // Cancellation resolves pending reads immediately. The underlying source may finish later.
    if (flushTrailing) await cancel();
    else void cancel();
    reader.releaseLock();
  }
}
