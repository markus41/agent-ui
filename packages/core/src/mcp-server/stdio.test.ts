import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { createLineReader, serveStdio, type StdioInput, type StdioOutput } from './stdio.js';
import { createCatalogMcpServer, type CatalogMcpServer } from './server.js';
import { readCatalogSource } from './source.js';

const source = readCatalogSource(join(import.meta.dirname, '../../dist'));

class FakeInput implements StdioInput {
  encoding: string | undefined;
  private readonly handlers = new Map<string, (chunk: string) => void>();

  setEncoding(encoding: 'utf8'): void {
    this.encoding = encoding;
  }

  on(event: 'data' | 'end', listener: (chunk: string) => void): void {
    this.handlers.set(event, listener);
  }

  push(chunk: string): void {
    this.handlers.get('data')?.(chunk);
  }

  end(): void {
    this.handlers.get('end')?.('');
  }
}

class FakeOutput implements StdioOutput {
  readonly chunks: string[] = [];
  write(chunk: string): void {
    this.chunks.push(chunk);
  }
  get lines(): string[] {
    return this.chunks.join('').split('\n').filter((line) => line !== '');
  }
}

describe('line reader', () => {
  it('reassembles messages split at arbitrary chunk boundaries', () => {
    const lines: string[] = [];
    const reader = createLineReader((line) => lines.push(line));
    reader.push('{"a":1}\n{"b":');
    reader.push('2}\n{"c":3}');
    expect(lines).toEqual(['{"a":1}', '{"b":2}']);
    reader.end();
    expect(lines).toEqual(['{"a":1}', '{"b":2}', '{"c":3}']);
  });

  it('ignores blank lines and does not replay a flushed tail', () => {
    const lines: string[] = [];
    const reader = createLineReader((line) => lines.push(line));
    reader.push('\n \n{"a":1}\n');
    reader.end();
    reader.end();
    expect(lines).toEqual(['{"a":1}']);
  });
});

describe('stdio transport', () => {
  function serve(): { input: FakeInput; output: FakeOutput; server: CatalogMcpServer } {
    const input = new FakeInput();
    const output = new FakeOutput();
    const server = createCatalogMcpServer(source);
    serveStdio(server, input, output);
    return { input, output, server };
  }

  it('writes exactly one newline-delimited response per request and none for a notification', () => {
    const { input, output } = serve();
    input.push(
      [
        JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }),
        JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
        JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }),
        '',
      ].join('\n'),
    );

    expect(output.lines).toHaveLength(2);
    expect(output.lines.map((line) => JSON.parse(line).id)).toEqual([1, 2]);
    expect(input.encoding).toBe('utf8');
  });

  it('never emits a raw newline inside a message, so one line is always one message', () => {
    const { input, output } = serve();
    input.push(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'resources/read',
        params: { uri: 'catalog://llms.txt' },
      })}\n`,
    );
    expect(output.lines).toHaveLength(1);
    const contents = JSON.parse(output.lines[0] ?? '').result.contents[0];
    expect(contents.text).toContain('\n');
  });

  it('reports a malformed line and keeps serving', () => {
    const { input, output } = serve();
    input.push('not json\n');
    input.push(`${JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'ping' })}\n`);
    expect(JSON.parse(output.lines[0] ?? '').error.code).toBe(-32700);
    expect(JSON.parse(output.lines[1] ?? '').id).toBe(9);
  });

  it('turns a throwing handler into an internal error rather than a dead session', () => {
    const input = new FakeInput();
    const output = new FakeOutput();
    serveStdio(
      {
        handle: () => null,
        handleLine: () => {
          throw new Error('handler exploded');
        },
      },
      input,
      output,
    );
    input.push('{}\n');
    const response = JSON.parse(output.lines[0] ?? '');
    expect(response.error).toEqual({ code: -32603, message: 'handler exploded' });
  });
});
