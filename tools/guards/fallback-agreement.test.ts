import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { TOKEN_DEFAULTS } from '@ahling_dev/agent-ui-tokens';
import { collectFiles, REPO_ROOT } from './source-scan.js';

/**
 * One token, one fallback.
 *
 * Every `var(--aui-x, FALLBACK)` is a SECOND definition of that token. There
 * are ~1,980 of them across the component layer. `token-coverage.test.ts`
 * asserts a fallback EXISTS; nothing asserted that the fallbacks AGREE, so the
 * token layer was free to fork at the fallback level.
 *
 * The fork is invisible until the one moment the fallback is load-bearing —
 * when the token is missing, which is exactly the un-themed host the fallbacks
 * were written for. So the divergence is undetectable in every environment
 * where it does no harm, and appears only where nothing is watching.
 *
 * This is not historical debt. `nav-item.css` and `page-header.css` were
 * written within an hour of this guard and both walked straight into it, from
 * opposite directions (26px and 24px against the settled 20px). Every new
 * component reproduces the defect on contact.
 *
 * WHAT THIS GUARD DOES NOT CLAIM. It asserts agreement, not correctness. A
 * token whose 61 sites all say the same wrong thing passes here. That is a
 * real hole and it is currently occupied: `TOKEN_DEFAULTS` — the authority in
 * `packages/tokens/src/contract.ts` — disagrees with the MAJORITY fallback for
 * three of the five tokens listed below. Failure messages print the token
 * default so the reader converges on the authority rather than on the vote,
 * but nothing here enforces it. A guard asserting `fallback === TOKEN_DEFAULTS`
 * is the natural successor and would fail on roughly 150 sites today.
 *
 * ON THE ALLOWLIST. Same shape as `theme-contrast.test.ts`, for the same
 * reason: it asserts in BOTH directions. Nothing outside the list may diverge,
 * and every entry on the list must STILL diverge. Converge a token and the
 * guard tells you to delete its entry, so the list cannot rot into permanent
 * tolerance. The entries are seeded, not fixed, because the files that hold
 * them belong to live lanes.
 */

const SCANNED_DIR = 'packages/core/src';

const sourceFiles = collectFiles(SCANNED_DIR, ['.ts', '.css']);

/** A single `var(--token, fallback)` occurrence. */
export type VarUse = {
  readonly token: string;
  /** `null` when the var() carries no fallback — `token-coverage` owns that. */
  readonly fallback: string | null;
  readonly line: number;
};

/** One `var()` fallback, tagged with where it was written. */
export type FallbackUse = {
  readonly token: string;
  readonly fallback: string;
  readonly site: string;
};

/** A token allowed, for now, to carry more than one fallback. */
export type Divergence = {
  readonly token: string;
  readonly reason: string;
};

/**
 * Blank out comments, PRESERVING newlines so reported line numbers stay true.
 *
 * Prose is not code. Four guards in this repo have matched their own
 * documentation today, and this one is especially exposed: the natural way to
 * document a token divergence is to write both values down next to each other,
 * which is precisely the pattern the guard hunts. A guard that reads its own
 * explanation as a violation teaches people to delete the explanation.
 *
 * Order matters, and it is the subtle part. Comment starts are tested BEFORE
 * quote starts, because the apostrophe in a prose comment ("don't", "it's")
 * would otherwise open a string that swallows the rest of the file. The
 * reverse case is safe for free: a `/*` inside a string literal is only ever
 * reached while already inside the quote, so it is copied through untouched.
 *
 * Line comments are stripped too, and quote tracking is what makes that safe:
 * `packages/core/src/components/avatar/avatar.test.ts` holds a base64 data URI
 * containing `///`, and a naive line-comment strip would delete the rest of
 * that line.
 */
export function stripComments(src: string): string {
  let out = '';
  let i = 0;
  let quote: string | null = null;
  while (i < src.length) {
    const c = src[i]!;
    if (quote !== null) {
      if (c === '\\') {
        out += src.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (c === quote) quote = null;
      out += c;
      i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end === -1 ? src.length : end + 2;
      out += src.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop;
      continue;
    }
    if (c === '/' && src[i + 1] === '/') {
      const nl = src.indexOf('\n', i);
      const stop = nl === -1 ? src.length : nl;
      out += ' '.repeat(stop - i);
      i = stop;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') quote = c;
    out += c;
    i++;
  }
  return out;
}

/**
 * Every `var()` in `src`, found by scanning with a paren-depth counter.
 *
 * A regex cannot do this. The fallback may contain both commas and parens:
 * `var(--aui-focus-ring, light-dark(#0d6f6a, #3dd6d0))` splits at the wrong
 * comma under `var\(([^,]+),([^)]+)\)`, and `var(--a, var(--b, #fff))` closes
 * at the wrong paren. Both shapes are on disk right now, and the first is what
 * hid two of the five divergences below from a regex-based survey — it read
 * the fallback as `light-dark(#0d6f6a`, which differs from `#3dd6d0` for the
 * wrong reason and agrees with nothing.
 *
 * The separating comma is the one at depth 1. `i` advances past each `var(`
 * rather than past its close, so a nested inner `var()` is found on the next
 * pass and recorded as its own use — the outer and inner tokens each get their
 * own fallback, which is what they are.
 */
export function extractVarFallbacks(src: string): VarUse[] {
  const out: VarUse[] = [];
  const lower = src.toLowerCase();
  let i = 0;
  // `i` only ever moves forward, so the line counter can move forward with it
  // instead of re-splitting the prefix at every match.
  let scannedTo = 0;
  let line = 1;
  while (i < src.length) {
    const start = lower.indexOf('var(', i);
    if (start === -1) break;
    let depth = 0;
    let j = start + 3;
    let commaAt = -1;
    for (; j < src.length; j++) {
      const c = src[j];
      if (c === '(') depth++;
      else if (c === ')') {
        depth--;
        if (depth === 0) break;
      } else if (c === ',' && depth === 1 && commaAt === -1) commaAt = j;
    }
    // Unbalanced parens: the file is malformed or truncated. Skip this one
    // rather than guess at where it ended.
    if (depth !== 0) {
      i = start + 4;
      continue;
    }
    const token = (commaAt === -1 ? src.slice(start + 4, j) : src.slice(start + 4, commaAt)).trim();
    const fallback = commaAt === -1 ? null : src.slice(commaAt + 1, j).trim();
    for (let k = scannedTo; k < start; k++) if (src[k] === '\n') line++;
    scannedTo = start;
    if (/^--[a-z0-9-]+$/i.test(token)) out.push({ token, fallback, line });
    i = start + 4;
  }
  return out;
}

/**
 * Collapse runs of whitespace so a value wrapped across lines in a `.ts`
 * template literal compares equal to the same value written on one line.
 *
 * WHITESPACE ONLY, deliberately. `.32` and `0.32` are NOT normalised to each
 * other, and neither are `0px` and `0`. Two authors who wrote a number
 * differently made two different edits, and a guard that quietly equates them
 * is asserting something it has not checked — CSS number equivalence is not
 * textual, and the moment this function starts approximating it, the guard's
 * green stops meaning "these agree" and starts meaning "these agree modulo
 * whatever this function happens to fold". Both choices are pinned by tests.
 *
 * On disk today this collapses nothing: the stylesheets are prettier-formatted
 * and uniform, and grouping raw vs normalised yields the same five divergent
 * tokens. It is here for the `.ts` template-literal case, not for a current
 * failure.
 */
export function normalizeFallback(fallback: string): string {
  return fallback.replace(/\s+/g, ' ').trim();
}

/** token -> normalised fallback -> the sites that wrote it. */
export function groupFallbacks(
  uses: readonly FallbackUse[],
): Map<string, Map<string, string[]>> {
  const groups = new Map<string, Map<string, string[]>>();
  for (const use of uses) {
    const byValue = groups.get(use.token) ?? new Map<string, string[]>();
    const value = normalizeFallback(use.fallback);
    const sites = byValue.get(value) ?? [];
    sites.push(use.site);
    byValue.set(value, sites);
    groups.set(use.token, byValue);
  }
  return groups;
}

/** Every token carrying more than one distinct fallback, sorted. */
export function divergentTokens(
  groups: ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>,
): string[] {
  return [...groups]
    .filter(([, byValue]) => byValue.size > 1)
    .map(([token]) => token)
    .sort();
}

function describeDivergence(
  token: string,
  byValue: ReadonlyMap<string, readonly string[]>,
): string {
  // Advisory only. Naming the authority is what turns "these disagree" into
  // "converge on this" — for three of the five seeded tokens the majority
  // fallback is the one that contradicts the contract, so "most sites win" is
  // the wrong repair and the reader needs to be told so at the failure.
  const authority = (TOKEN_DEFAULTS as Record<string, string | undefined>)[token];
  const lines = [...byValue]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([value, sites]) => {
      const shown = sites.slice(0, 3).join(', ');
      const rest = sites.length > 3 ? ` (+${sites.length - 3} more)` : '';
      const matches = authority !== undefined && normalizeFallback(authority) === value;
      return `    ${JSON.stringify(value)} x${sites.length}${matches ? '  <- matches TOKEN_DEFAULTS' : ''}\n      ${shown}${rest}`;
    });
  const head = `  ${token} has ${byValue.size} distinct fallbacks`;
  const auth = authority === undefined ? '' : `\n    TOKEN_DEFAULTS says: ${JSON.stringify(authority)}`;
  return `${head}${auth}\n${lines.join('\n')}`;
}

/** Divergences not covered by the allowlist, rendered for a failure message. */
export function findUnallowedDivergences(
  groups: ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>,
  allowed: readonly Divergence[],
): string[] {
  const allowedTokens = new Set(allowed.map((a) => a.token));
  return divergentTokens(groups)
    .filter((token) => !allowedTokens.has(token))
    .map((token) => describeDivergence(token, groups.get(token)!));
}

/**
 * Allowlist entries that no longer describe a divergence.
 *
 * The half that stops the list rotting. An entry whose token has converged is
 * not harmless — it is a silenced assertion that will never speak again, and
 * the next fork of that token ships unseen.
 */
export function findStaleAllowances(
  groups: ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>,
  allowed: readonly Divergence[],
): string[] {
  const stale: string[] = [];
  for (const entry of allowed) {
    const byValue = groups.get(entry.token);
    if (byValue === undefined) {
      stale.push(
        `${entry.token} no longer appears as a var() fallback anywhere — delete its entry from ALLOWED_DIVERGENCE`,
      );
      continue;
    }
    if (byValue.size === 1) {
      stale.push(
        `${entry.token} has converged on ${JSON.stringify([...byValue.keys()][0])} and AGREES — delete its entry from ALLOWED_DIVERGENCE`,
      );
    }
  }
  return stale;
}

/**
 * Known, measured, and owned by a live lane. Each entry is a debt with a named
 * resolution, not a silenced warning. Seeded 2026-08-18 from the five
 * divergences on disk; none of the CSS was touched, because those files belong
 * to other lanes.
 */
const ALLOWED_DIVERGENCE: readonly Divergence[] = [
  {
    token: '--aui-fs-title',
    reason:
      'agent-form/app-host/artifact-preview/card/chart/dialog/drawer/file-upload/interrupt-prompt/progress/radio-group/record-header/spinner say "20px" (15 sites), approval-card.css:65 says "22px", nav-item.css:128 says "26px". The contract uses calc(1.25rem * var(--aui-text-scale, 1)), so fixed px fallbacks cannot reproduce root-font and personal scaling; 20px matches only a 16px browser root at text scale 1. Membership re-derived 2026-09-07 by the U2 component-adoption pass, which promoted page-header off this token onto --aui-fs-heading and data-grid/empty-state onto --aui-fs-title-lg: the former 24px group is gone, and this reason names the sites that are actually on disk rather than the ones that were. Resolution: needs a design ruling on the static stand-in before any site changes. The other four entries this list once held (--aui-color-primary-text, --aui-focus-ring, --aui-ease-standard, --aui-shadow-sm) were converged onto contract.ts on 2026-08-18, 138 sites across 49 files, and deleted from here because this guard demands it.',
  },
];

const uses: FallbackUse[] = [];
for (const file of sourceFiles) {
  const site = relative(REPO_ROOT, file).split('\\').join('/');
  for (const use of extractVarFallbacks(stripComments(readFileSync(file, 'utf8')))) {
    if (use.fallback === null) continue;
    uses.push({ token: use.token, fallback: use.fallback, site: `${site}:${use.line}` });
  }
}
const groups = groupFallbacks(uses);

describe('token fallback agreement', () => {
  it('scanned a real corpus', () => {
    // Vacuity pin. A parser that stopped matching, or a scan pointed at a
    // directory that moved, would make every assertion below pass over an
    // empty set — the exact shape of green that carries no information. These
    // are lower bounds on a corpus that only grows.
    expect(sourceFiles.length, `too few files under ${SCANNED_DIR}`).toBeGreaterThan(120);
    expect(uses.length, 'too few var() fallbacks — the parser is probably broken').toBeGreaterThan(
      1500,
    );
    expect(groups.size, 'too few distinct tokens — the parser is probably broken').toBeGreaterThan(
      60,
    );
  });

  it('every token carries exactly one fallback across the component layer', () => {
    const failures = findUnallowedDivergences(groups, ALLOWED_DIVERGENCE);
    expect(failures, `\ntoken fallbacks disagree:\n${failures.join('\n')}\n`).toEqual([]);
  });

  it('every allowed divergence still diverges — a converged token must be deleted from the list', () => {
    const stale = findStaleAllowances(groups, ALLOWED_DIVERGENCE);
    expect(stale, `\n${stale.join('\n')}\n`).toEqual([]);
  });

  it('every allowed entry is load-bearing — dropping any one of them turns the guard red on the real tree', () => {
    // The proof that this file's green is the allowlist's doing and not the
    // parser's silence. Run against the actual corpus, once per entry: remove
    // that entry and the guard must fail, naming that token. An entry that
    // survives its own removal is covering nothing.
    for (const entry of ALLOWED_DIVERGENCE) {
      const without = ALLOWED_DIVERGENCE.filter((d) => d.token !== entry.token);
      const failures = findUnallowedDivergences(groups, without);
      expect(
        failures.length,
        `dropping ${entry.token} from ALLOWED_DIVERGENCE changed nothing — the entry is not load-bearing`,
      ).toBe(1);
      expect(failures[0]).toContain(entry.token);
    }
    // And with no allowlist at all, the failures are exactly these tokens —
    // so the list is complete as well as load-bearing.
    expect(divergentTokens(groups)).toEqual([...ALLOWED_DIVERGENCE].map((d) => d.token).sort());
  });

  it('every allowed divergence names the values, the authority, and the resolution', () => {
    // An allowance without a resolution is an excuse. These are debts.
    const thin = ALLOWED_DIVERGENCE.filter((d) => d.reason.trim().length < 80);
    expect(thin.map((d) => d.token)).toEqual([]);
    const unresolved = ALLOWED_DIVERGENCE.filter((d) => !/resolution:/i.test(d.reason));
    expect(unresolved.map((d) => d.token)).toEqual([]);
  });
});

/**
 * Parser proofs, driven entirely by fixture strings.
 *
 * Nothing below mutates a file on disk. A guard proved by editing the tree it
 * guards can leave that edit behind, and one did today.
 */
describe('extractVarFallbacks (string inputs)', () => {
  it('splits at the depth-1 comma, not the first comma', () => {
    // The shape that hid --aui-focus-ring and --aui-color-primary-text
    // from a regex survey.
    const src = '.x{outline-color:var(--aui-focus-ring, light-dark(#0d6f6a, #3dd6d0));}';
    expect(extractVarFallbacks(src)).toEqual([
      { token: '--aui-focus-ring', fallback: 'light-dark(#0d6f6a, #3dd6d0)', line: 1 },
    ]);
  });

  it('closes at the matching paren, not the first paren, and records both nested tokens', () => {
    const src = '.x{color:var(--aui-a, var(--aui-b, #0b1521));}';
    expect(extractVarFallbacks(src)).toEqual([
      { token: '--aui-a', fallback: 'var(--aui-b, #0b1521)', line: 1 },
      { token: '--aui-b', fallback: '#0b1521', line: 1 },
    ]);
  });

  it('keeps commas inside an rgba() fallback', () => {
    const src = '.x{box-shadow:var(--aui-shadow-sm, 0 1px 2px rgba(0, 0, 0, 0.32));}';
    expect(extractVarFallbacks(src)[0]?.fallback).toBe('0 1px 2px rgba(0, 0, 0, 0.32)');
  });

  it('reports a null fallback rather than inventing one', () => {
    expect(extractVarFallbacks('.x{color:var(--aui-text);}')).toEqual([
      { token: '--aui-text', fallback: null, line: 1 },
    ]);
  });

  it('reports the line the var() was written on', () => {
    const src = '.a{}\n.b{}\n.c{color:var(--aui-text, #fff);}';
    expect(extractVarFallbacks(src)[0]?.line).toBe(3);
  });

  it('skips an unbalanced var() instead of swallowing the rest of the file', () => {
    const src = '.x{color:var(--aui-a, #fff;}\n.y{color:var(--aui-b, #000);}';
    expect(extractVarFallbacks(src).map((u) => u.token)).toEqual(['--aui-b']);
  });
});

describe('stripComments (string inputs)', () => {
  it('MUTATION 4: a disagreeing pair inside a block comment does NOT trip the guard', () => {
    const src = [
      '/* --aui-fs-title used to be var(--aui-fs-title, 99px) here; we',
      '   moved it to var(--aui-fs-title, 11px) and don\'t want it back. */',
      '.x{font-size:var(--aui-fs-title, 20px);}',
    ].join('\n');
    const found = extractVarFallbacks(stripComments(src));
    expect(found).toEqual([{ token: '--aui-fs-title', fallback: '20px', line: 3 }]);
    const g = groupFallbacks(found.map((u) => ({ token: u.token, fallback: u.fallback!, site: 'x' })));
    expect(divergentTokens(g)).toEqual([]);
  });

  it('a disagreeing pair inside a line comment does NOT trip the guard', () => {
    const src = ['// was var(--aui-fs-title, 99px)', '.x{font-size:var(--aui-fs-title, 20px);}'].join(
      '\n',
    );
    expect(extractVarFallbacks(stripComments(src))).toEqual([
      { token: '--aui-fs-title', fallback: '20px', line: 2 },
    ]);
  });

  it("an apostrophe in a comment does not open a string that swallows the next rule", () => {
    // The failure this ordering prevents: prose comments here are full of
    // "don't" and "it's", and a quote-first stripper loses everything after
    // one of them.
    const src = "/* we don't do this */\n.x{color:var(--aui-text, #fff);}";
    expect(extractVarFallbacks(stripComments(src))).toEqual([
      { token: '--aui-text', fallback: '#fff', line: 2 },
    ]);
  });

  it('a comment-looking sequence inside a string literal is left alone', () => {
    const src = "const u = 'data:image/gif;base64,R0lGODlh///yH5'; const c = 'var(--aui-text, #fff)';";
    expect(stripComments(src)).toBe(src);
  });

  it('preserves line numbers across a multi-line comment', () => {
    const src = '/* one\n   two\n   three */\n.x{color:var(--aui-text, #fff);}';
    expect(extractVarFallbacks(stripComments(src))[0]?.line).toBe(4);
  });
});

describe('normalizeFallback (string inputs)', () => {
  it('folds whitespace runs and a wrapped template-literal value', () => {
    expect(normalizeFallback('0 1px 2px   rgba(0, 0, 0, 0.32),\n  0 4px 12px rgba(0, 0, 0, 0.38)')).toBe(
      '0 1px 2px rgba(0, 0, 0, 0.32), 0 4px 12px rgba(0, 0, 0, 0.38)',
    );
  });

  it('does NOT fold number spelling — .32 and 0.32 stay distinct', () => {
    // Pinned deliberately. Equating them would make the guard assert something
    // it has not checked; see normalizeFallback.
    expect(normalizeFallback('rgba(0,0,0,.32)')).not.toBe(normalizeFallback('rgba(0,0,0,0.32)'));
  });
});

describe('the allowlist asserts in both directions (fixture-driven mutations)', () => {
  const site = (n: number) => `fixture.css:${n}`;
  const allowed: readonly Divergence[] = [{ token: '--aui-fs-title', reason: 'seeded' }];

  function build(rows: readonly (readonly [string, string])[]) {
    return groupFallbacks(rows.map(([token, fallback], i) => ({ token, fallback, site: site(i) })));
  }

  it('MUTATION 1: a fresh divergence outside the allowlist FAILS the guard', () => {
    const g = build([
      ['--aui-fs-title', '20px'],
      ['--aui-fs-title', '26px'],
      ['--aui-space-4', '16px'],
      ['--aui-space-4', '18px'], // planted
    ]);
    const failures = findUnallowedDivergences(g, allowed);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('--aui-space-4');
    expect(failures[0]).toContain('"18px"');
  });

  it('MUTATION 2: removing an allowlist entry FAILS, naming that token', () => {
    const g = build([
      ['--aui-fs-title', '20px'],
      ['--aui-fs-title', '26px'],
    ]);
    expect(findUnallowedDivergences(g, allowed)).toEqual([]);
    const failures = findUnallowedDivergences(g, []);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toContain('--aui-fs-title');
  });

  it('MUTATION 3: an allowlist entry for a token that AGREES is reported stale', () => {
    const g = build([
      ['--aui-fs-title', '20px'],
      ['--aui-fs-title', '20px'],
    ]);
    expect(findUnallowedDivergences(g, allowed)).toEqual([]);
    const stale = findStaleAllowances(g, allowed);
    expect(stale).toHaveLength(1);
    expect(stale[0]).toContain('--aui-fs-title');
    expect(stale[0]).toContain('delete its entry');
  });

  it('an allowlist entry for a token that vanished is reported stale', () => {
    const stale = findStaleAllowances(build([['--aui-space-4', '16px']]), allowed);
    expect(stale).toHaveLength(1);
    expect(stale[0]).toContain('no longer appears');
  });

  it('names the contract value when one exists, so the reader converges on the authority', () => {
    const g = build([
      ['--aui-ease-standard', 'ease'],
      ['--aui-ease-standard', 'cubic-bezier(0.2, 0, 0, 1)'],
    ]);
    const [message] = findUnallowedDivergences(g, []);
    expect(message).toContain('TOKEN_DEFAULTS says');
    expect(message).toContain('matches TOKEN_DEFAULTS');
  });
});
