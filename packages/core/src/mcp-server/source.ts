import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { CatalogDocument, TokenRecord } from './catalog-document.js';
import { parseRecipesDocument, type RecipesDocument } from './recipes-document.js';

/**
 * Everything the server answers from, read once at start-up out of the
 * installed package's OWN `dist/`.
 *
 * There is no absolute path and no configuration anywhere in here: the
 * directory is resolved from this module's own location, so wherever npm
 * put the package — a global install, a workspace, a pnpm store link — the server
 * reads the catalog it actually shipped with. A server that could be pointed
 * at some other catalog would answer questions about a library the caller does
 * not have installed, which is worse than refusing.
 */
export interface DocResource {
  /** Slash-separated path relative to `dist/docs/`, e.g. `mcp-apps/catalog-server.md`. */
  readonly path: string;
  readonly text: string;
}

export interface CatalogSource {
  readonly catalog: CatalogDocument;
  readonly llmsTxt: string;
  readonly skill: string;
  readonly tokens: readonly TokenRecord[];
  readonly docs: readonly DocResource[];
  /**
   * `dist/recipes.json`, when the recipes build step (U-164) has run.
   * Absent — never an empty array — when the file is not there, so a caller
   * can tell "no recipes shipped" from "recipes are not built into this
   * package at all".
   */
  readonly recipes?: RecipesDocument;
  /** The `dist/` directory this source was read from, for tools that load further built modules lazily (e.g. `runtime-catalog.ts`). */
  readonly distDir: string;
}

/**
 * `<package>/dist/`, resolved from this module's own location.
 *
 * `import.meta.dirname`, not `new URL('../', import.meta.url)`: under a DOM
 * test environment the global `URL` resolves against the document's location
 * rather than the base it is handed, so the URL form silently points at a web
 * origin. A function rather than a module-level constant for the same reason —
 * a location this module cannot resolve must fail for the one caller that
 * needs it, not at import time for every caller that does not.
 */
export function packageDistDir(): string {
  return join(import.meta.dirname, '..');
}

interface CssCustomDataDocument {
  readonly properties?: readonly { readonly name?: unknown; readonly description?: unknown }[];
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

/**
 * Splits `"<note> Default: <value>."` — the one sentence shape
 * `scripts/editor-custom-data.mts` writes for every token — back into its two
 * halves. A description that does not match keeps its whole text as the note
 * and publishes no default, so a change to that generator degrades this tool
 * rather than breaking it.
 */
export function parseTokenDescription(name: string, description: string): TokenRecord {
  const match = /^(.*?)\s*Default:\s*(.+)\.$/s.exec(description);
  if (!match?.[2]) return { name, note: description.trim() };
  return { name, note: (match[1] ?? '').trim(), default: match[2].trim() };
}

export function readTokenRecords(cssCustomData: CssCustomDataDocument): readonly TokenRecord[] {
  return (cssCustomData.properties ?? [])
    .filter(
      (property): property is { name: string; description: string } =>
        typeof property.name === 'string' && typeof property.description === 'string',
    )
    .map((property) => parseTokenDescription(property.name, property.description));
}

/**
 * Every `*.md` file under `<distDir>/docs/`, read whole and keyed by its
 * slash-separated path relative to that directory.
 *
 * Absent entirely (an older build, or a consumer that stripped `dist/docs`)
 * degrades to an empty list rather than throwing: the hand-written guides are
 * a convenience resource, not one of the four artifacts a missing copy of
 * which means the install itself is broken.
 */
export function readDocResources(distDir: string): readonly DocResource[] {
  const docsDir = join(distDir, 'docs');
  if (!existsSync(docsDir)) return [];
  const docs: DocResource[] = [];
  for (const entry of readdirSync(docsDir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    // Node's `withFileTypes` dirents carry the containing directory as
    // `parentPath` (Node 20+) or `path` (older Node); either resolves back to
    // an absolute directory this joins the file name onto.
    const parentPath = (entry as { parentPath?: string; path?: string }).parentPath ?? entry.path;
    const absolute = join(parentPath, entry.name);
    const relativePath = relative(docsDir, absolute).split(sep).join('/');
    docs.push({ path: relativePath, text: readFileSync(absolute, 'utf8') });
  }
  return docs.sort((left, right) => left.path.localeCompare(right.path));
}

/**
 * Reads `dist/recipes.json` when the recipes build step has produced one,
 * validating it against the RECIPES.JSON CONTRACT on the way in.
 *
 * `dist/recipes.json` is built by a different group (U-164) than this
 * server (U-166) reads it, on its own schedule, so a shape drift here is
 * invisible to this package's own typecheck. A document that fails
 * validation degrades exactly like a missing one — `undefined`, so the four
 * recipe tools answer their already-tested "no recipes.json shipped" path —
 * rather than either crashing catalog start-up over one optional artifact,
 * or handing the tools data that merely looks right until a specific field
 * is read. The reason is written once to stderr (stdout is the JSON-RPC
 * channel in stdio mode) so a broken build is diagnosable, not just quiet.
 */
export function readRecipes(distDir: string): RecipesDocument | undefined {
  const path = join(distDir, 'recipes.json');
  if (!existsSync(path)) return undefined;
  try {
    return parseRecipesDocument(readJson<unknown>(path), path);
  } catch (error) {
    process.stderr.write(
      `agent-ui-kit-mcp: ignoring ${path} — ${error instanceof Error ? error.message : String(error)}\n`,
    );
    return undefined;
  }
}

/** Reads the published artifacts the server serves. Throws if a required one is absent. */
export function readCatalogSource(distDir: string = packageDistDir()): CatalogSource {
  const catalog = readJson<CatalogDocument>(join(distDir, 'catalog.json'));
  if (!Array.isArray(catalog.components) || catalog.components.length === 0) {
    throw new Error(`${join(distDir, 'catalog.json')} carries no catalog entries.`);
  }
  const recipes = readRecipes(distDir);
  return {
    catalog,
    llmsTxt: readFileSync(join(distDir, 'llms.txt'), 'utf8'),
    skill: readFileSync(join(distDir, 'skills', 'agent-ui', 'SKILL.md'), 'utf8'),
    tokens: readTokenRecords(readJson<CssCustomDataDocument>(join(distDir, 'css-custom-data.json'))),
    docs: readDocResources(distDir),
    ...(recipes ? { recipes } : {}),
    distDir,
  };
}
