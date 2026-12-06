/**
 * CLI wrapper around `buildPage` -- writes the harness page to disk so it
 * can be opened directly in a browser, or pointed at by Playwright, rather
 * than only exercised through `buildPage()` in a test.
 *
 * Mirrors `tools/specimen/build.mts`'s CLI shape: an optional output path
 * as the first argument, defaulting next to this file.
 *
 * Usage: `pnpm exec tsx tools/visual/build-page.mts [out.html]`, then open
 * `out.html?entry=DataGrid&state=ready&theme=dark&brand=brand-forward&mode=inline`
 * (the query string works the same way on a `file://` URL as it does over
 * http).
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPage, stagePreviewAssets } from './page.js';

const here = dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] ?? join(here, 'page.html');

const html = await buildPage();
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html, 'utf8');
// Same as harness.ts: a same-origin relative preview image is named
// relative to this output file, so it has to land next to it too.
stagePreviewAssets(dirname(out));
console.log(`visual harness page: ${out} (${(html.length / 1024).toFixed(1)} KB)`);
