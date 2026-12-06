import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const REPO_ROOT = resolve(import.meta.dirname, '../..');

export function readText(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), 'utf8');
}

/**
 * The same CSS with every `@layer` wrapper removed: the `@layer a, b;` order
 * statement dropped, and each `@layer name { ... }` block replaced by its own
 * body.
 *
 * Every guard that parses `root.css` reads STRUCTURE — top-level rules, the
 * base rule's selector list, a theme block's body. Wrapping the stylesheet in
 * `@layer aui.tokens { ... }` made the whole file one top-level rule whose
 * selector is `@layer aui.tokens`, which is not a change those parsers
 * survive: `token-contract.test.ts` read that wrapper as the base rule, and
 * `theme-contrast.test.ts`'s colour-scheme scan swallowed the first real rule
 * into the wrapper's prelude without failing. Unwrapping once, here, keeps the
 * layer an ownership fact about the cascade instead of a thing five separate
 * regexes each have to know about.
 *
 * Depth-tracked rather than a regex: the wrapper's closing brace is the LAST
 * `}` in the file, and both `[^}]*` and a lazy `[\s\S]*?` stop at the first
 * one. Nested layers unwrap too, so `@layer a { @layer b { ... } }` collapses.
 */
export function unwrapCssLayers(css: string): string {
  const source = css.replace(/@layer\s+[^{};]*;/g, '');
  const open = /@layer\s*[^{};]*\{/g;
  let out = '';
  let i = 0;
  while (i < source.length) {
    open.lastIndex = i;
    const match = open.exec(source);
    if (match === null) {
      out += source.slice(i);
      break;
    }
    out += source.slice(i, match.index);
    const bodyStart = match.index + match[0].length;
    // Walk from the wrapper's own `{` to the `}` that closes it, so a nested
    // rule's braces cannot be mistaken for the end of the layer.
    let depth = 1;
    let j = bodyStart;
    for (; j < source.length && depth > 0; j++) {
      if (source[j] === '{') depth++;
      else if (source[j] === '}') depth--;
    }
    // When the block is balanced, `j - 1` is its closing brace. When it is not
    // (a truncated file), take the rest of the source: the caller then sees the
    // body that exists rather than nothing at all.
    const balanced = depth === 0;
    out += unwrapCssLayers(source.slice(bodyStart, balanced ? j - 1 : source.length));
    i = balanced ? j : source.length;
  }
  return out;
}

/** Every custom property NAME declared anywhere in the given CSS. */
export function findCssDeclarations(css: string): Set<string> {
  const names = new Set<string>();
  for (const match of css.matchAll(/(--[a-z0-9-]+)\s*:/gi)) {
    names.add(match[1]!);
  }
  return names;
}

/**
 * Replace every `var(...)` expression with the literal `VAR`, so a raw-colour
 * scan doesn't mistake a var()'s mandated literal fallback (`var(--x, #fff)`)
 * for a bare colour in the surrounding source. A regex can't do this alone —
 * fallbacks can nest (`var(--a, var(--b, #000))`) and can themselves contain
 * parens (`var(--x, rgba(0,0,0,.5))`) — so this walks the string tracking
 * paren depth to find each var(...) call's true closing paren.
 */
export function stripVarExpressions(src: string): string {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const idx = src.toLowerCase().indexOf('var(', i);
    if (idx === -1) {
      out += src.slice(i);
      break;
    }
    out += src.slice(i, idx);
    let depth = 0;
    let j = idx + 3;
    for (; j < src.length; j++) {
      if (src[j] === '(') depth++;
      else if (src[j] === ')') {
        depth--;
        if (depth === 0) {
          j++;
          break;
        }
      }
    }
    out += 'VAR';
    i = j;
  }
  return out;
}

/**
 * Where a component stylesheet lives when it is shared rather than owned.
 *
 * A sheet directly under `packages/core/src` is one every catalog entry can
 * adopt: `state-styles.css` is the shared visual language for the five
 * non-ready states, `slotted-controls.css` the shape a host-supplied control
 * takes inside a library container. A guard that scans only
 * `packages/core/src/components` misses the most token-dense rules in the
 * catalog — the ones that reach every component at once.
 *
 * Named as a DIRECTORY rather than as a list of files on purpose. The list
 * form was one literal path, and adding `slotted-controls.css` beside
 * `state-styles.css` left the next shared sheet outside the enumeration in
 * exactly the same way — a hole that reopens silently, because a sheet nobody
 * scans produces no failure until it carries a violation. The directory closes
 * the class: a new shared sheet is inside the scan the moment it exists.
 */
export const SHARED_STYLESHEET_DIR = 'packages/core/src';

/**
 * The shared component stylesheets: every `.css` file directly under
 * `SHARED_STYLESHEET_DIR`, not recursing into `components/` (which
 * `catalogStyleSources` walks separately) or any other subtree.
 */
export function sharedComponentStylesheets(): string[] {
  const dir = join(REPO_ROOT, SHARED_STYLESHEET_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((entry) => entry.endsWith('.css'))
    .map((entry) => join(dir, entry))
    .filter((full) => statSync(full).isFile())
    .sort();
}

/**
 * Every stylesheet and component source the token rules apply to: the whole
 * component tree, plus the shared stylesheets its entries adopt.
 */
export function catalogStyleSources(extensions: string[] = ['.ts', '.css']): string[] {
  const files = collectFiles('packages/core/src/components', extensions);
  return [...files, ...sharedComponentStylesheets()];
}

/** Recursively collect files under a repo-relative directory, filtered by extension. */
export function collectFiles(relativeDir: string, extensions: string[]): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir)) {
      if (entry === 'node_modules' || entry === 'dist') continue;
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (extensions.some((e) => entry.endsWith(e))) out.push(full);
    }
  };
  walk(join(REPO_ROOT, relativeDir));
  return out;
}
