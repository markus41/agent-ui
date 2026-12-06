import { createReadStream, existsSync, realpathSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json'],
  ['.md', 'text/markdown; charset=utf-8'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.xml', 'application/xml; charset=utf-8'],
  ['.png', 'image/png'],
  ['.mp4', 'video/mp4'],
  ['.mp3', 'audio/mpeg'],
  ['.vtt', 'text/vtt; charset=utf-8'],
  ['.webm', 'video/webm'],
  ['.svg', 'image/svg+xml'],
  ['.woff2', 'font/woff2'],
]);
const directory = resolve(process.argv[2] ?? join(import.meta.dirname, 'dist'));
const port = Number(process.env.AUI_SHOWCASE_PORT ?? 4184);
const assembled = existsSync(join(directory, 'catalog/showcase.html'));
const index = assembled ? '/catalog/showcase.html' : '/showcase.html';
if (!existsSync(join(directory, index))) throw new Error('Build the live showcase with pnpm docs:showcase.');
const root = realpathSync(directory);

function staticFile(pathname: string) {
  const candidate = resolve(root, `.${pathname}`);
  if (!candidate.startsWith(root + sep) || !existsSync(candidate)) return;
  const file = realpathSync(candidate);
  if (file.startsWith(root + sep) && statSync(file).isFile()) return file;
}

function fileFor(url: string) {
  const location = new URL(url, 'http://127.0.0.1');
  const path = decodeURIComponent(location.pathname);
  if (path === '/') return { file: staticFile(index) };
  const pathname = path.endsWith('/') ? path + 'index.html' : path;
  const direct = staticFile(pathname);
  if (direct || !assembled) return { file: direct };
  const file = staticFile('/catalog' + pathname);
  if (file && extname(file) === '.html') return { redirect: '/catalog' + location.pathname + location.search };
  return { file };
}

function byteRange(header: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2]) || size === 0) return;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (Number.isSafeInteger(start) && start >= 0 && start <= end && start < size) return { start, end };
}

function serveMedia(request: IncomingMessage, response: ServerResponse, file: string, contentType: string) {
  const size = statSync(file).size;
  const requested = request.headers.range;
  const range = requested ? byteRange(requested, size) : undefined;
  response.setHeader('accept-ranges', 'bytes');
  if (requested && !range) {
    response.writeHead(416, { 'content-range': `bytes */${size}` }).end();
    return;
  }
  response.setHeader('content-type', contentType);
  response.setHeader('x-content-type-options', 'nosniff');
  response.setHeader('cache-control', 'no-cache');
  response.setHeader('content-length', range ? range.end - range.start + 1 : size);
  if (range) response.setHeader('content-range', `bytes ${range.start}-${range.end}/${size}`);
  response.writeHead(range ? 206 : 200);
  if (request.method === 'HEAD') response.end();
  else createReadStream(file, range).pipe(response);
}

createServer((request, response) => {
  const method = request.method;
  if (method !== 'GET' && method !== 'HEAD') {
    response.writeHead(405, { allow: 'GET, HEAD' }).end();
    return;
  }
  try {
    const { file, redirect } = fileFor(request.url ?? '/');
    if (redirect) {
      response.writeHead(308, { location: redirect }).end();
      return;
    }
    if (!file) {
      response.writeHead(404).end();
      return;
    }
    const extension = extname(file);
    const contentType = MIME.get(extension) ?? 'application/octet-stream';
    if (extension === '.mp4' || extension === '.mp3') {
      serveMedia(request, response, file, contentType);
      return;
    }
    response.writeHead(200, {
      'content-type': contentType,
      'cache-control': 'no-cache',
      'x-content-type-options': 'nosniff',
    });
    if (method === 'HEAD') response.end();
    else createReadStream(file).on('error', () => response.destroy()).pipe(response);
  } catch {
    response.writeHead(400).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`Live Components · http://127.0.0.1:${port}/`));
