/**
 * The declarative code sample on every component page has to be a message the
 * runtime would actually accept.
 *
 * Audit B-P1: the site advertises three delivery modes and the Markdown twin
 * carries a "Declarative (A2UI)" section for every entry, but the HTML page a
 * human browses offered only the controlled HTML snippet and the optional
 * Blazor panel -- 0 of 80 pages had an A2UI example.
 *
 * A sample nobody validates is worse than none, so this parses each emitted
 * message with the library's own `parseA2UIMessage` at its default accepted
 * versions. That default is what caught the first draft of the generator: it
 * emitted the tidier single-message `v1.0` form, which a default host rejects
 * with "unsupported protocol version" because `parseA2UIMessage` accepts only
 * `v0.9`/`v0.9.1` unless the host opts in.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ensureBuilt } from './render-page.test-helper.mts';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..');
const componentsDir = join(here, 'dist', 'components');

const unescape = (html) =>
  html
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

/** The messages in one page's A2UI panel, or null when the page has no panel. */
function a2uiMessages(html) {
  const block = html.match(/<code id="[^"]*-a2ui">([\s\S]*?)<\/code>/);
  if (!block) return null;
  return unescape(block[1])
    .trim()
    .split(/\n\n(?=\{)/)
    .map((chunk) => JSON.parse(chunk));
}

test('every component page ships an A2UI sample the runtime accepts', async () => {
  ensureBuilt();
  const { parseA2UIMessage } = await import(
    pathToFileURL(join(repoRoot, 'packages/a2ui/dist/index.js')).href
  );

  const pages = readdirSync(componentsDir).filter((file) => file.endsWith('.html'));
  // Non-vacuity: an empty dist would otherwise pass every assertion below.
  assert.ok(pages.length > 50, `expected the full catalog to be built, saw ${pages.length} pages`);

  const missing = [];
  const rejected = [];
  let messages = 0;

  for (const page of pages) {
    const parsed = a2uiMessages(readFileSync(join(componentsDir, page), 'utf8'));
    if (!parsed) {
      missing.push(page);
      continue;
    }
    for (const message of parsed) {
      // Default accepted versions on purpose -- that is what a host that has
      // not opted in to anything will do with this snippet.
      const result = parseA2UIMessage(message);
      if (!result.success) rejected.push(`${page}: ${JSON.stringify(result.problems)}`);
      messages += 1;
    }
  }

  assert.deepEqual(missing, [], 'every component page carries a declarative sample');
  assert.deepEqual(rejected, [], 'every emitted A2UI message parses');
  assert.equal(messages, pages.length * 2, 'each page emits createSurface then updateComponents');
});

test('the sample carries the entry\'s real props, flattened onto the component node', () => {
  ensureBuilt();
  // ActionCard has a curated preview, so its sample must show that payload and
  // not a schema-derived "sample" string. Flattened, because `normalizeNode`
  // routes every non-reserved key into props -- a nested "props" object would
  // silently become a prop called "props".
  const html = readFileSync(join(componentsDir, 'aui-action-card.html'), 'utf8');
  const [createSurface, updateComponents] = a2uiMessages(html);

  assert.equal(createSurface.version, 'v0.9');
  assert.ok(createSurface.createSurface.catalogId, 'v0.9 createSurface requires a catalogId');

  const [node] = updateComponents.updateComponents.components;
  assert.equal(node.component, 'ActionCard');
  assert.equal(node.props, undefined, 'props are flattened onto the node, never nested');
  assert.equal(node.phase, 'offered');
  assert.match(node.summary, /Q3 pricing/);
});
