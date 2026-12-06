#!/usr/bin/env node
/**
 * Serves `tools/dojo/dist/` at the route the deployed site uses.
 *
 *     node tools/dojo/serve.mts        # http://127.0.0.1:4178/catalog/dojo/
 *
 * The mount path matters and is not a convenience: the dojo's own links are
 * relative, but the MCP Apps tab `fetch`es its widget documents, and a `file://`
 * document cannot fetch anything — Chromium treats every `file://` URL as an
 * opaque origin and refuses the request with no usable error. So the smoke gate
 * needs an origin, and serving at `/catalog/dojo/` rather than `/` is what makes
 * the local run and the deployed run the same run.
 *
 * Read-only, loopback-only, no directory listing, and every path resolved back
 * inside `dist/` before it is opened. A preview server that can serve a path
 * outside its root is a file-disclosure bug however short-lived it is.
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(join(here, 'dist'));

export const MOUNT = '/catalog/dojo/';
export const DEFAULT_PORT = 4178;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

/** The file a request resolves to, or null when it escapes the root. */
export function resolveRequest(pathname) {
  if (!pathname.startsWith(MOUNT)) return null;
  const relative = decodeURIComponent(pathname.slice(MOUNT.length)) || 'index.html';
  const target = resolve(join(root, normalize(relative)));
  if (target !== root && !target.startsWith(root + sep)) return null;
  if (!existsSync(target)) return null;
  const stats = statSync(target);
  if (stats.isDirectory()) {
    const index = join(target, 'index.html');
    return existsSync(index) ? index : null;
  }
  return target;
}

export function createDojoServer() {
  return createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/catalog/dojo') {
      response.writeHead(302, { location: MOUNT });
      response.end();
      return;
    }
    const file = resolveRequest(url.pathname);
    if (file === null) {
      response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      response.end(`Not found. The dojo is served at ${MOUNT}\n`);
      return;
    }
    response.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      // The deployed site scopes `X-Frame-Options: SAMEORIGIN` to this route.
      // Mirrored here so the local run and the deployed run frame identically.
      'x-frame-options': 'SAMEORIGIN',
    });
    createReadStream(file).pipe(response);
  });
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('serve.mts')) {
  if (!existsSync(root)) {
    process.stderr.write('tools/dojo: no dist/. Run `pnpm docs:dojo` first.\n');
    process.exit(1);
  }
  const port = Number(process.env['DOJO_PORT'] ?? DEFAULT_PORT);
  createDojoServer().listen(port, '127.0.0.1', () => {
    process.stdout.write(`tools/dojo: http://127.0.0.1:${port}${MOUNT}\n`);
  });
}
