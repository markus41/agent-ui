import { JSON_RPC_ERROR, type CatalogMcpServer, type JsonRpcResponse } from './server.js';

/**
 * The stdio transport: one JSON message per line, UTF-8, no framing headers.
 *
 * MCP's stdio transport is newline-delimited JSON — there is deliberately no
 * `Content-Length` header here. A message may therefore never contain a raw
 * newline, which `JSON.stringify` already guarantees (it escapes them inside
 * strings), so writing one line per response is correct without any escaping
 * pass of our own.
 *
 * The stream types are structural rather than `NodeJS.ReadableStream`: the
 * published declaration must type-check in a consumer that has not installed
 * Node's own types, and a test drives this with two small fakes rather than a
 * real process.
 */

export interface StdioInput {
  setEncoding(encoding: 'utf8'): unknown;
  on(event: 'data', listener: (chunk: string) => void): unknown;
  on(event: 'end', listener: () => void): unknown;
}

export interface StdioOutput {
  write(chunk: string): unknown;
}

/**
 * Feeds arbitrary chunk boundaries into whole lines.
 *
 * A pipe splits wherever it likes: two requests can arrive in one chunk and
 * one request can arrive in six. Anything that assumed a chunk was a message
 * would work by luck against a fast client and fail against a slow one.
 */
export function createLineReader(onLine: (line: string) => void): {
  readonly push: (chunk: string) => void;
  readonly end: () => void;
} {
  let buffer = '';
  return {
    push(chunk: string) {
      buffer += chunk;
      let newline = buffer.indexOf('\n');
      while (newline !== -1) {
        const line = buffer.slice(0, newline);
        buffer = buffer.slice(newline + 1);
        if (line.trim() !== '') onLine(line);
        newline = buffer.indexOf('\n');
      }
    },
    end() {
      // A client that closes the pipe without a trailing newline still sent a
      // complete message; dropping it would lose the last answer of a session.
      const line = buffer;
      buffer = '';
      if (line.trim() !== '') onLine(line);
    },
  };
}

function internalErrorResponse(error: unknown): JsonRpcResponse {
  // A bug in one handler must not take the session down: the client gets an
  // internal error for that one request and keeps its connection.
  return {
    jsonrpc: '2.0',
    id: null,
    error: {
      code: JSON_RPC_ERROR.internal,
      message: error instanceof Error ? error.message : String(error),
    },
  };
}

/**
 * Almost every response is synchronous, and stays written to `output` before
 * this call returns — exactly the behavior every existing caller and test
 * here already depends on. Only the one or two tools that genuinely await
 * something (`validate_a2ui_payload`'s dynamic import, chiefly) return a
 * `Promise`, and those are deferred onto `pending` below so writes for the
 * lines that follow do not have to wait for them one at a time; still, an
 * async response can land after a later SYNC response's write if lines are
 * pushed close together — this transport does not promise strict wire order
 * across a mix of sync and async calls, only that every response is written
 * exactly once and no raw newline ever lands inside one.
 */
function answer(server: CatalogMcpServer, line: string): JsonRpcResponse | Promise<JsonRpcResponse> | null {
  try {
    const result = server.handleLine(line);
    return result instanceof Promise ? result.catch(internalErrorResponse) : result;
  } catch (error) {
    return internalErrorResponse(error);
  }
}

export function serveStdio(
  server: CatalogMcpServer,
  input: StdioInput,
  output: StdioOutput,
): void {
  let pending: Promise<void> = Promise.resolve();
  const reader = createLineReader((line) => {
    const result = answer(server, line);
    if (result instanceof Promise) {
      pending = pending.then(() => result).then((response) => {
        if (response) output.write(`${JSON.stringify(response)}\n`);
      });
    } else if (result) {
      output.write(`${JSON.stringify(result)}\n`);
    }
  });
  input.setEncoding('utf8');
  input.on('data', (chunk: string) => reader.push(chunk));
  input.on('end', () => reader.end());
}
