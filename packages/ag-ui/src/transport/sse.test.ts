import { describe, expect, it } from 'vitest';
import { decodeSseFrames, readSseResponse } from './sse.js';
import { AG_UI_LIMITS } from '../protocol.js';
import { consumeAgUiEvents, createAgentRunStore } from '../store.js';

const encoder = new TextEncoder();

async function* chunksOf(...chunks: readonly string[]): AsyncGenerator<string, void, undefined> {
  for (const chunk of chunks) yield chunk;
}

async function collect(source: AsyncIterable<string>): Promise<string[]> {
  const payloads: string[] = [];
  for await (const payload of source) payloads.push(payload);
  return payloads;
}

function byteStream(parts: readonly Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(part);
      controller.close();
    },
  });
}

/**
 * A minimal stand-in for the host's `fetch` result. Deliberately not a real
 * `Response`: the package under test never makes the request, so the only
 * surface these tests are allowed to depend on is the one it reads.
 */
function responseOf(
  body: ReadableStream<Uint8Array> | null,
  init: { status?: number; statusText?: string } = {},
): Response {
  const status = init.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: init.statusText ?? 'OK',
    body,
  } as unknown as Response;
}

describe('SSE frame grammar', () => {
  it('decodes LF-delimited frames', async () => {
    expect(await collect(decodeSseFrames(chunksOf('data: one\n\ndata: two\n\n')))).toEqual([
      'one',
      'two',
    ]);
  });

  it('decodes CRLF-delimited frames', async () => {
    expect(await collect(decodeSseFrames(chunksOf('data: one\r\n\r\ndata: two\r\n\r\n')))).toEqual([
      'one',
      'two',
    ]);
  });

  it('decodes bare-CR-delimited frames', async () => {
    expect(await collect(decodeSseFrames(chunksOf('data: one\r\rdata: two\r\r')))).toEqual([
      'one',
      'two',
    ]);
  });

  it('does not split a CRLF that straddles a chunk boundary', async () => {
    // The phantom-blank-line bug: resolving the CR early dispatches `one`
    // alone and leaves `two` in a second frame.
    expect(await collect(decodeSseFrames(chunksOf('data: one\r', '\ndata: two\r\n\r\n')))).toEqual([
      'one\ntwo',
    ]);
  });

  it('splits mixed delimiters without leaking a CR into the next field name', async () => {
    // The case a length-guessing splitter corrupts: the stray CR rides into
    // the next frame, breaks its field name, and the frame is silently dropped.
    expect(
      await collect(decodeSseFrames(chunksOf('data: a\n\r\ndata: b\r\n\ndata: c\n\n'))),
    ).toEqual(['a', 'b', 'c']);
  });

  it('reassembles a frame split mid-token across chunks', async () => {
    expect(await collect(decodeSseFrames(chunksOf('da', 'ta: {"a"', ':1}\n', '\n')))).toEqual([
      '{"a":1}',
    ]);
  });

  it('joins multi-line data with a single LF', async () => {
    expect(
      await collect(decodeSseFrames(chunksOf('data: line one\ndata: line two\ndata: \n\n'))),
    ).toEqual(['line one\nline two\n']);
  });

  it('ignores comments and every non-data field', async () => {
    expect(
      await collect(
        decodeSseFrames(
          chunksOf(': keep-alive\nevent: message\nid: 42\nretry: 3000\ndata: kept\n\n'),
        ),
      ),
    ).toEqual(['kept']);
  });

  it('dispatches a trailing frame that never receives its blank line', async () => {
    expect(await collect(decodeSseFrames(chunksOf('data: first\n\ndata: last')))).toEqual([
      'first',
      'last',
    ]);
  });

  it('dispatches a trailing frame terminated only by a deferred CR', async () => {
    expect(await collect(decodeSseFrames(chunksOf('data: last\r')))).toEqual(['last']);
  });

  it('dispatches nothing for a frame carrying no data field', async () => {
    expect(
      await collect(decodeSseFrames(chunksOf(': ping\n\nevent: noop\n\ndata: real\n\n'))),
    ).toEqual(['real']);
  });

  it('strips exactly one space after the colon and tolerates a bare field name', async () => {
    expect(
      await collect(decodeSseFrames(chunksOf('data:  padded\n\ndata\n\ndata:tight\n\n'))),
    ).toEqual([' padded', '', 'tight']);
  });

  it('strips a leading byte order mark once', async () => {
    expect(await collect(decodeSseFrames(chunksOf('﻿data: one\n\ndata: ﻿two\n\n')))).toEqual(
      ['one', '﻿two'],
    );
  });

  it('refuses an unterminated line that would grow the buffer without bound', async () => {
    const flood = 'data: '.concat('x'.repeat(AG_UI_LIMITS.maxJsonFrameCharacters));
    await expect(collect(decodeSseFrames(chunksOf(flood)))).rejects.toThrow(
      /line exceeds its supported size limit/,
    );
  });

  it('refuses a frame whose data lines accumulate past the frame limit', async () => {
    const line = `data: ${'x'.repeat(64 * 1024)}\n`;
    const frame = line.repeat(Math.ceil(AG_UI_LIMITS.maxJsonFrameCharacters / (64 * 1024)) + 1);
    await expect(collect(decodeSseFrames(chunksOf(frame)))).rejects.toThrow(
      /frame exceeds its supported size limit/,
    );
  });
});

describe('readSseResponse', () => {
  it('yields one payload per event from a byte stream', async () => {
    const response = responseOf(byteStream([encoder.encode('data: one\n\ndata: two\n\n')]));
    expect(await collect(readSseResponse(response))).toEqual(['one', 'two']);
  });

  it('keeps a multi-byte character whole across a chunk boundary', async () => {
    const bytes = encoder.encode('data: {"delta":"café"}\n\n');
    const split = bytes.indexOf(0xc3) + 1; // between the two bytes of "é"
    const response = responseOf(byteStream([bytes.slice(0, split), bytes.slice(split)]));
    expect(await collect(readSseResponse(response))).toEqual(['{"delta":"café"}']);
  });

  it('throws on a non-2xx response', async () => {
    await expect(
      collect(readSseResponse(responseOf(null, { status: 503, statusText: 'Service Unavailable' }))),
    ).rejects.toThrow(/failed with 503 Service Unavailable/);
  });

  it('throws when the response carries no body', async () => {
    await expect(collect(readSseResponse(responseOf(null)))).rejects.toThrow(/carried no body/);
  });

  it('cancels the body when the consumer stops early', async () => {
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('data: one\n\ndata: two\n\n'));
      },
      cancel() {
        cancelled = true;
      },
    });
    for await (const payload of readSseResponse(responseOf(stream))) {
      expect(payload).toBe('one');
      break;
    }
    expect(cancelled).toBe(true);
  });
});

describe('AbortSignal', () => {
  it('ends the iterable instead of throwing when the request is aborted', async () => {
    const controller = new AbortController();
    const response = responseOf(
      new ReadableStream<Uint8Array>({
        start(streamController) {
          streamController.enqueue(encoder.encode('data: one\n\n'));
          controller.signal.addEventListener(
            'abort',
            () => {
              streamController.error(
                Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' }),
              );
            },
            { once: true },
          );
        },
      }),
    );

    const seen: string[] = [];
    for await (const payload of readSseResponse(response)) {
      seen.push(payload);
      controller.abort();
    }
    expect(seen).toEqual(['one']);
  });

  it('reports an aborted run through consumeAgUiEvents', async () => {
    const controller = new AbortController();
    let reads = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(streamController) {
        reads += 1;
        if (reads === 1) {
          streamController.enqueue(
            encoder.encode('data: {"type":"RUN_STARTED","threadId":"thread","runId":"run"}\n\n'),
          );
          return undefined;
        }
        // Never settles: the run stays open until the consumer aborts.
        return new Promise<void>(() => {});
      },
    });

    const store = createAgentRunStore();
    const running = new Promise<void>((resolve) => {
      const unsubscribe = store.subscribe((snapshot) => {
        if (snapshot.status !== 'running') return;
        unsubscribe();
        resolve();
      });
    });
    const consuming = consumeAgUiEvents(readSseResponse(responseOf(stream)), store, {
      jsonStrings: true,
      signal: controller.signal,
      flushIntervalMs: 1,
    });
    await running;
    controller.abort();

    const result = await consuming;
    expect(result.aborted).toBe(true);
    expect(result.consumed).toBe(1);
    expect(result.snapshot.error?.code).toBe('AG_UI_TRANSPORT_ABORTED');
  });
});

describe('end to end through the store', () => {
  it('drives a complete run from an event stream with no consumer-side parsing', async () => {
    const frames = [
      { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' },
      { type: 'TEXT_MESSAGE_START', messageId: 'm1' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'Hello ' },
      { type: 'TEXT_MESSAGE_CONTENT', messageId: 'm1', delta: 'world' },
      { type: 'TEXT_MESSAGE_END', messageId: 'm1' },
      { type: 'RUN_FINISHED', threadId: 'thread', runId: 'run' },
    ];
    // Split across chunk boundaries that fall inside frames and inside delimiters.
    const wire = frames.map((frame) => `data: ${JSON.stringify(frame)}\r\n\r\n`).join('');
    const bytes = encoder.encode(wire);
    const parts: Uint8Array[] = [];
    for (let offset = 0; offset < bytes.length; offset += 37) {
      parts.push(bytes.slice(offset, offset + 37));
    }

    const store = createAgentRunStore();
    const result = await consumeAgUiEvents(
      readSseResponse(responseOf(byteStream(parts))),
      store,
      { jsonStrings: true },
    );

    expect(result.consumed).toBe(frames.length);
    expect(result.rejected).toBe(0);
    expect(result.aborted).toBe(false);
    expect(result.truncated).toBe(false);
    expect(result.snapshot.status).toBe('completed');
    expect(result.snapshot.messages[0]).toMatchObject({ text: 'Hello world', status: 'complete' });
  });

  it('surfaces a mid-run stream failure as a transport error, not a protocol one', async () => {
    let reads = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        reads += 1;
        if (reads === 1) {
          controller.enqueue(
            encoder.encode('data: {"type":"RUN_STARTED","threadId":"t","runId":"r"}\n\n'),
          );
          return;
        }
        controller.error(new Error('socket reset by peer'));
      },
    });
    const store = createAgentRunStore();
    const result = await consumeAgUiEvents(readSseResponse(responseOf(stream)), store, {
      jsonStrings: true,
    });
    expect(result.consumed).toBe(1);
    expect(result.rejected).toBe(0);
    expect(result.snapshot.error).toMatchObject({
      source: 'transport',
      message: 'socket reset by peer',
    });
  });

  it('records a response that fails before the run starts', async () => {
    // The first failure a new consumer meets: the backend is down, so the
    // source throws before any RUN_STARTED. It reaches the view model as an
    // `error` outcome carrying the transport reason, which every surface then
    // projects as `offline`. This test used to pin the opposite — a dropped
    // failure, indistinguishable from a backend that sent nothing — until #182.
    const store = createAgentRunStore();
    const result = await consumeAgUiEvents(
      readSseResponse(responseOf(null, { status: 500, statusText: 'Internal Server Error' })),
      store,
      { jsonStrings: true },
    );
    expect(result.consumed).toBe(0);
    expect(result.transportError?.source).toBe('transport');
    expect(result.snapshot.status).toBe('error');
    expect(result.snapshot.error?.code).toBe('AG_UI_TRANSPORT_ERROR');
  });
});
