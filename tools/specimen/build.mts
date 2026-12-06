/**
 * Bundles the specimen gallery into ONE self-contained HTML file.
 *
 * `lit` is inlined (not external) because the output has to run with no
 * network at all — the same constraint an MCP Apps widget document lives
 * under. The token sheet is read from packages/tokens/src/root.css rather
 * than restated here, so the specimen can never drift from the contract.
 */

import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeNonAscii } from '../visual/page.js';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '../..');

const out = process.argv[2] ?? join(here, 'gallery.html');

// A host that supplies its own document shell (an Artifact page, a docs site
// that injects the page into a template) must get a fragment: a second
// doctype inside <body> is invalid and, worse, misleading — it looks like the
// document is in standards mode when the wrapper is what actually decides.
const fragment = process.argv.includes('--fragment');

const result = await build({
  entryPoints: [join(here, 'gallery.ts')],
  bundle: true,
  minify: true,
  // IIFE, not ESM, so the page opens straight off disk. A `type="module"`
  // script is fetched under module rules even when it is inline, and a
  // file:// document has a null origin — so double-clicking the built file
  // gets a blank page in some browsers while the same file over http works.
  // A self-contained specimen that only renders from a web server is not
  // self-contained.
  format: 'iife',
  // Must be below esnext. The components use TC39 standard decorators, which
  // no browser ships yet; at target esnext esbuild passes them through
  // verbatim and the bundle is a syntax error the moment it is parsed —
  // a blank page, and (because the failure is at parse time) an empty
  // console. Naming a real target is what makes esbuild lower them.
  target: 'es2022',
  write: false,
  loader: { '.css': 'text' },
  define: { 'process.env.NODE_ENV': '"production"' },
  // Escape every non-ASCII character to \uXXXX. The sort arrows and the
  // chevron are the only ones -- but `charset: 'ascii'` alone does NOT reach
  // them: esbuild preserves a TAGGED template literal's exact source text
  // (every component's markup is written as `` html`...` ``), so this option
  // escapes plain strings and minified output but leaves `tool-call-card.ts`'s
  // literal chevron untouched. `escapeNonAscii` below (from tools/visual/page.ts,
  // which found and documented this gap) sweeps the bundle text itself after
  // esbuild runs, which is what actually closes it. Verified: this repo has
  // no host guaranteed to serve the file with a charset header, and the meta
  // charset below only covers the CSS/markup around the script, not the
  // script's own bytes if some future host serves this .html without any
  // charset at all.
  charset: 'ascii',
});

const script = result.outputFiles?.[0];
if (!script) throw new Error('esbuild produced no output');
const scriptText = escapeNonAscii(script.text);

const tokens = readFileSync(join(repoRoot, 'packages/tokens/src/root.css'), 'utf8');

// The doctype is load-bearing, not decoration. Without it the browser is in
// quirks mode, where <table> does NOT inherit `color` from its ancestors —
// so every cell falls back to the literal in `var(--aui-text, #f7f9fc)`
// and a light-themed grid renders near-white text on white. The components
// are correct; the document around them was not.
const page = `${fragment ? '' : '<!doctype html>\n'}<meta charset="utf-8">
<title>Agent UI Specimen</title>
<style>
${tokens}

/* Page furniture only. Every component below styles itself from the same
   token contract; nothing here reaches inside a shadow root. */
body {
  margin: 0;
  background: var(--aui-surface-base, #060b14);
  color: var(--aui-text, #f7f9fc);
  font-family: var(--aui-font-sans, system-ui);
  font-size: var(--aui-fs-body, 16px);
  line-height: 1.5;
}
.page { max-inline-size: 1180px; margin: 0 auto; padding: var(--aui-space-6, 32px) var(--aui-space-5, 24px) var(--aui-space-6, 32px); }
header { padding-block-end: var(--aui-space-5, 24px); border-block-end: 1px solid var(--aui-line-subtle, rgba(255,255,255,.09)); margin-block-end: var(--aui-space-6, 32px); }
h1 { font-size: var(--aui-fs-display, 40px); font-weight: var(--aui-weight-strong, 650); margin: 0 0 var(--aui-space-2, 8px); letter-spacing: -0.02em; }
h2 { font-size: var(--aui-fs-title, 22px); font-weight: var(--aui-weight-strong, 650); margin: 0 0 var(--aui-space-1, 4px); }
.lede { margin: 0 0 var(--aui-space-5, 24px); color: var(--aui-text-soft, #b9c5d2); }
.note { margin: 0 0 var(--aui-space-4, 16px); color: var(--aui-text-muted, #7f91a5); font-size: var(--aui-fs-caption, 14px); }
section { margin-block-end: var(--aui-space-6, 32px); }
.stack { display: flex; flex-direction: column; gap: var(--aui-space-3, 12px); }
.kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: var(--aui-space-3, 12px); }
.split { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: var(--aui-space-3, 12px); align-items: start; }
.eyebrow { margin: 0 0 var(--aui-space-2, 8px); font-size: var(--aui-fs-caption, 14px); letter-spacing: 0.1em; text-transform: uppercase; color: var(--aui-color-primary, #3dd6d0); font-weight: var(--aui-weight-medium, 500); }
section > h2:empty, section > .note:empty { display: none; }
.controls { display: flex; flex-wrap: wrap; gap: var(--aui-space-4, 16px); align-items: end; }
.control { display: flex; flex-direction: column; gap: var(--aui-space-1, 4px); font-size: var(--aui-fs-caption, 14px); color: var(--aui-text-muted, #7f91a5); }
.control select, .control input[type='range'] { font: inherit; font-size: var(--aui-fs-caption, 14px); color: var(--aui-text, #f7f9fc); background: var(--aui-surface-raised, #0b1521); border: 1px solid var(--aui-line-strong, rgba(255,255,255,.18)); border-radius: var(--aui-radius-md, 10px); padding: var(--aui-space-2, 8px); accent-color: var(--aui-color-primary, #3dd6d0); }
.control input[type='checkbox'] { inline-size: 18px; block-size: 18px; accent-color: var(--aui-color-primary, #3dd6d0); }
:focus-visible { outline: var(--aui-focus-width, 2px) solid var(--aui-focus-ring, #3dd6d0); outline-offset: var(--aui-focus-offset, 2px); }
</style>
<div id="app"></div>
<script>
${scriptText}
</script>
`;

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, page, 'utf8');
console.log(`specimen: ${out} (${(page.length / 1024).toFixed(1)} KB)`);
