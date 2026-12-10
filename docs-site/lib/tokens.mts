/**
 * The token model behind the Tokens page.
 *
 * Values come from `TOKEN_DEFAULTS` in the BUILT `@ahling_dev/agent-ui-tokens`
 * package -- the same object `contract.test.ts` asserts against and the same
 * one every guard reads. Nothing here restates a value.
 *
 * Two things `TOKEN_DEFAULTS` cannot supply on its own, and where each comes
 * from instead:
 *
 * - The GROUPING. The contract's own section comments ("Surfaces --", "Roles",
 *   "Categorical series", ...) are the authored taxonomy, and they carry the
 *   reasoning that makes the page worth reading -- why series colours are
 *   kept apart from status colours, why the palette is eight roles. Those are
 *   parsed out of `packages/tokens/src/contract.ts`, so re-grouping a token
 *   there re-groups it here. Parsing is best-effort: if the file's shape ever
 *   changes, `groupsFromPrefix()` still places every token by name and the
 *   page loses the prose, not the tokens.
 *
 * - The THEME and PALETTE variants. A token's value under `[data-theme]` or
 *   `[data-palette]` is CSS, computed by the cascade, and half of them are
 *   `color-mix()` expressions that only a real engine can resolve. The page
 *   therefore renders live swatches under real theme and palette wrappers and
 *   reads the resolved values back with `getComputedStyle` at runtime; the
 *   only build-time job here is discovering which palettes exist, by reading
 *   the `[data-palette='...']` blocks out of the shipped `root.css`.
 */

import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * How each token is best shown. Decided from the VALUE first and the name
 * second, so a token added later gets a sensible specimen without this file
 * being touched -- and an unrecognised one falls through to its literal
 * value rather than being dropped.
 */
export function specimenKind(name, value) {
  if (/^(#|rgb|hsl|oklch|light-dark\(|color-mix\()/i.test(value)) return 'color';
  if (/^--aui-(surface|text$|text-soft|text-muted|line|series|palette)/.test(name)) return 'color';
  if (/^--aui-space-/.test(name)) return 'space';
  if (/^--aui-radius-/.test(name)) return 'radius';
  if (/^--aui-fs-/.test(name)) return 'fontsize';
  if (/^--aui-weight-/.test(name)) return 'weight';
  if (/^--aui-font-/.test(name)) return 'fontfamily';
  if (/^--aui-dur-/.test(name)) return 'duration';
  if (/^--aui-ease-/.test(name)) return 'easing';
  return 'scalar';
}

/** Fallback taxonomy, by name, when the contract source cannot be parsed. */
function groupsFromPrefix(names) {
  const buckets = new Map();
  const place = (title, name) => {
    if (!buckets.has(title)) buckets.set(title, { title, prose: '', tokens: [] });
    buckets.get(title).tokens.push(name);
  };
  for (const name of names) {
    if (/^--aui-surface-/.test(name)) place('Surfaces', name);
    else if (/^--aui-text(-soft|-muted)?$/.test(name)) place('Foreground', name);
    else if (/^--aui-color-/.test(name)) place('Roles', name);
    else if (/^--aui-series-/.test(name)) place('Categorical series', name);
    else if (/^--aui-line-/.test(name)) place('Lines', name);
    else if (/^--aui-(fs-|font-|weight-|text-scale)/.test(name)) place('Type', name);
    else if (/^--aui-(space-|density)/.test(name)) place('Space', name);
    else if (/^--aui-radius-/.test(name)) place('Radius', name);
    else if (/^--aui-(dur-|ease-)/.test(name)) place('Motion', name);
    else if (/^--aui-focus-/.test(name)) place('Focus', name);
    else if (/^--aui-palette-/.test(name)) place('Palette', name);
    else place('Other', name);
  }
  return [...buckets.values()];
}

/**
 * Splits a comment run into a short section heading and the rationale that
 * follows it.
 *
 * The contract's headings are written as `Surfaces -- an alpha-composed
 * ladder...`: a name, a dash, then the reasoning. Cutting at the first dash
 * or sentence end recovers both. Some runs have no such break and are a
 * single long sentence, and those must not become a heading the width of a
 * paragraph -- so a title still over the limit is cut again at its first
 * comma or colon and the remainder joins the prose.
 */
function splitHeading(text) {
  const clean = text.replace(/\s+/g, ' ').trim();
  const dashed = /^(.{2,60}?)(?:\s+[-–—]{1,2}\s+|:\s+|\.\s+)([\s\S]*)$/.exec(clean);
  let title = (dashed ? dashed[1] : clean).replace(/[.:,]$/, '').trim();
  let prose = dashed ? dashed[2].trim() : '';

  if (title.length > 44) {
    const cut = /^(.{2,44})[,:]\s+([\s\S]*)$/.exec(title);
    if (cut) {
      title = cut[1].trim();
      prose = prose ? `${cut[2].trim()} ${prose}` : cut[2].trim();
    }
  }
  return { title, prose };
}

/**
 * Reads the section headings, per-token notes and token order straight out
 * of the contract source.
 *
 * Deliberately simple and deliberately fail-soft. It walks the
 * `TOKEN_DEFAULTS` object literal line by line and distinguishes the two
 * kinds of comment the file actually contains by the one signal that
 * separates them there: a comment run that FOLLOWS A BLANK LINE opens a new
 * section, and a comment run that does not is an inline note about the very
 * next token. Without that distinction the note on `--aui-color-primary-text`
 * reads as a section heading and cuts "Roles" in half.
 */
async function groupsFromContractSource(repoRoot, names) {
  const path = join(repoRoot, 'packages/tokens/src/contract.ts');
  if (!existsSync(path)) return null;

  const source = await readFile(path, 'utf8');
  const start = source.indexOf('export const TOKEN_DEFAULTS');
  if (start < 0) return null;
  const body = source.slice(start);

  const known = new Set(names);
  const groups = [];
  const notes = new Map();
  let current = null;
  let comment = [];
  let commentOpensSection = true;
  let lastWasBlank = true;

  for (const raw of body.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('} as const')) break;

    if (line.startsWith('//')) {
      if (comment.length === 0) commentOpensSection = current === null || lastWasBlank;
      comment.push(line.replace(/^\/\/\s?/, ''));
      lastWasBlank = false;
      continue;
    }

    const declared = /^'(--aui-[a-z0-9-]+)'\s*:/.exec(line);
    if (declared) {
      const name = declared[1];
      if (comment.length > 0) {
        const text = comment.join(' ');
        if (commentOpensSection) {
          const { title, prose } = splitHeading(text);
          current = { title: title || 'Tokens', prose, tokens: [] };
          groups.push(current);
        } else {
          notes.set(name, text.replace(/\s+/g, ' ').trim());
        }
        comment = [];
      }
      if (!current) {
        current = { title: 'Tokens', prose: '', tokens: [] };
        groups.push(current);
      }
      if (known.has(name)) current.tokens.push(name);
      lastWasBlank = false;
      continue;
    }

    lastWasBlank = line === '';
  }

  const placed = new Set(groups.flatMap((group) => group.tokens));
  const missed = names.filter((name) => !placed.has(name));
  if (missed.length > 0) groups.push({ title: 'Other', prose: '', tokens: missed });

  const nonEmpty = groups.filter((group) => group.tokens.length > 0);
  return nonEmpty.length > 0 ? { groups: nonEmpty, notes } : null;
}

/** Every `[data-palette='x']` the shipped stylesheet defines, in file order. */
function palettesFromRootCss(css) {
  const found = [];
  for (const match of css.matchAll(/\[data-palette=['"]([a-z0-9-]+)['"]\]/gi)) {
    if (!found.includes(match[1])) found.push(match[1]);
  }
  return found;
}

/** Loads everything the tokens page needs. */
export async function loadTokenModel(repoRoot) {
  const tokens = await import(
    pathToFileURL(join(repoRoot, 'packages/tokens/dist/index.js')).href
  );
  const defaults = tokens.TOKEN_DEFAULTS;
  const names = Object.keys(defaults);

  const rootCssPath = join(repoRoot, 'packages/tokens/dist/root.css');
  const rootCss = await readFile(rootCssPath, 'utf8');

  const parsed = await groupsFromContractSource(repoRoot, names);
  const groups = parsed?.groups ?? groupsFromPrefix(names);
  const notes = parsed?.notes ?? new Map();

  return {
    packageName: tokens.PACKAGE_NAME,
    defaults,
    names,
    groupingSource: parsed ? 'contract.ts section comments' : 'token name prefixes',
    groups: groups.map((group) => ({
      ...group,
      tokens: group.tokens.map((name) => ({
        name,
        value: defaults[name],
        note: notes.get(name) ?? '',
        kind: specimenKind(name, defaults[name]),
      })),
    })),
    paletteRoles: names.filter((name) => name.startsWith('--aui-palette-')),
    palettes: palettesFromRootCss(rootCss),
    deprecatedAliases: tokens.DEPRECATED_ALIASES ?? {},
    rootCss,
  };
}
