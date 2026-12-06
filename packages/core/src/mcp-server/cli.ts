#!/usr/bin/env node
import { createCatalogMcpServer } from './server.js';
import { readCatalogSource } from './source.js';
import { serveStdio } from './stdio.js';
import { startHttpServer } from './http.js';

/**
 * The `agent-ui-kit-mcp` bin (alias: `agent-ui-kit-catalog-mcp`).
 *
 * Reads the catalog out of the package it was installed as part of, then by
 * default speaks newline-delimited JSON-RPC on stdio until stdin closes.
 * Nothing is written to stdout except protocol messages — a stray
 * `console.log` here would corrupt the stream, which is why the start-up
 * failure below goes to stderr and exits rather than reporting itself on the
 * wire.
 *
 * `--http <port> [--host <host>]` serves the same handler over one
 * JSON-RPC-request-per-`POST /` instead, for a host that cannot spawn a
 * stdio child process. `--host` defaults to `127.0.0.1`; pass it explicitly
 * to bind a tailnet or LAN interface, which this never does on its own.
 */
function parseHttpArgs(argv: readonly string[]): { readonly port: number; readonly host?: string } | undefined {
  const httpIndex = argv.indexOf('--http');
  if (httpIndex === -1) return undefined;
  const portText = argv[httpIndex + 1];
  const port = Number(portText);
  if (portText === undefined || !Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`--http requires a port number (0-65535), got ${JSON.stringify(portText)}.`);
  }
  const hostIndex = argv.indexOf('--host');
  const host = hostIndex === -1 ? undefined : argv[hostIndex + 1];
  if (hostIndex !== -1 && !host) throw new Error('--host requires a value.');
  return host === undefined ? { port } : { port, host };
}

try {
  const source = readCatalogSource();
  const server = createCatalogMcpServer(source);
  const httpOptions = parseHttpArgs(process.argv.slice(2));
  if (httpOptions) {
    const handle = await startHttpServer(server, httpOptions);
    process.stderr.write(`agent-ui-kit-mcp listening on http://${handle.host}:${handle.port}\n`);
  } else {
    serveStdio(server, process.stdin, process.stdout);
  }
} catch (error) {
  process.stderr.write(
    `agent-ui-kit-mcp could not start: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
