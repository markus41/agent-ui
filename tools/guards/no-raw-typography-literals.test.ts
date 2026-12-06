import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
import { catalogStyleSources, stripVarExpressions, REPO_ROOT } from './source-scan.js';

/**
 * Vertical rhythm and tracking come from tokens, the way colour already does.
 *
 * `token-coverage.test.ts` has forbidden a raw colour in the component layer
 * for a long time, and the result is a colour system nobody can drift out of.
 * The type system had no such rule, and drifted exactly as far as you would
 * expect: 49 hard-coded `line-height` declarations across EIGHT distinct
 * values (1, 1.2, 1.25, 1.3, 1.4, 1.5, 1.55, 1.6) and 12 `letter-spacing`
 * literals across five, with vertical rhythm decided per stylesheet. U1 shipped
 * `--aui-leading-tight|snug|normal|relaxed` and
 * `--aui-tracking-tight|normal|wide` and recorded which raw value each rung
 * absorbs; this guard is what stops the ninth value ever being written.
 *
 * WHAT COUNTS AS A VIOLATION. A `line-height` or `letter-spacing` declaration
 * whose value is not a `var()`. `inherit`, `normal` and `unset` are allowed:
 * they are not a chosen rhythm, they are a statement that the rhythm belongs
 * to the ancestor — which is the opposite of the drift this guards against.
 *
 * WHY THE `font:` SHORTHAND IS CHECKED TOO. `font: 12px/1.5 sans-serif` sets a
 * line-height without ever writing the property name, so a guard that only
 * reads the longhand can be walked around by accident. `font: inherit` — the
 * form the catalog actually uses, 40-odd times — carries no size and therefore
 * no leading, so only a shorthand containing a `/` is reported.
 *
 * WHAT IT SCANS, AND WHAT IT DELIBERATELY DOES NOT. The stylesheets of every
 * catalog component plus the shared state stylesheet, and every component
 * source that is not a test. A component's `*.test.ts` is excluded on purpose:
 * those files QUOTE their stylesheet back as assertion strings, so scanning
 * them would report a test for asserting the very thing this guard wants
 * asserted — and the fix a person would reach for is deleting the assertion.
 * The exclusion is pinned by a test below so it cannot silently widen.
 */

/** `line-height: X;` / `letter-spacing: X;` where X is not a var() or an inherit. */
const RAW_LEADING = /\b(line-height|letter-spacing)\s*:\s*([^;{}]+)/gi;
/** A `font:` shorthand carrying a `size/leading` pair. */
const FONT_SHORTHAND_WITH_LEADING = /\bfont\s*:\s*[^;{}]*\/[^;{}]*/gi;

/** Values that name no rhythm of their own, so they are not drift. */
const INHERITED = new Set(['inherit', 'normal', 'unset', 'revert', 'initial']);

/** The placeholder `stripVarExpressions` leaves behind for a whole var() call. */
const VAR_PLACEHOLDER = 'VAR';

/** Block comments — the only comment form these stylesheets use. */
export function stripComments(src: string): string {
  // Prose is not code. A comment that explains WHICH raw value a rung absorbed
  // ("tight absorbs 1/1.2/1.25") is documentation, and a guard that reads its
  // own explanation as a violation teaches people to delete the explanation.
  return src.replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * Every raw typography literal in `src`, as `property: value` strings.
 *
 * The var() strip runs first, so `line-height: var(--aui-leading-snug, 1.3)`
 * reduces to `line-height: VAR` and is clean, while the `1.3` inside the
 * fallback is never seen as a declaration in its own right. That is the same
 * order `token-coverage.test.ts` uses for colours, and for the same reason:
 * P3 MANDATES that literal fallback, so reporting it would forbid the contract.
 */
export function findRawTypographyOffenders(src: string): string[] {
  const code = stripVarExpressions(stripComments(src));
  const offenders: string[] = [];
  for (const match of code.matchAll(RAW_LEADING)) {
    const property = match[1]!.toLowerCase();
    const value = match[2]!.trim();
    if (value === VAR_PLACEHOLDER) continue;
    if (INHERITED.has(value.toLowerCase())) continue;
    offenders.push(`${property}: ${value}`);
  }
  for (const match of code.matchAll(FONT_SHORTHAND_WITH_LEADING)) {
    offenders.push(match[0]!.trim());
  }
  return offenders;
}

/** Catalog stylesheets plus component sources, minus the tests that quote them. */
export function scannedFiles(): string[] {
  return catalogStyleSources().filter((file) => !file.endsWith('.test.ts'));
}

const files = scannedFiles();

describe('no raw typography literals in the component layer', () => {
  it('scanned a real corpus', () => {
    // Vacuity pin, the same shape the other source guards carry. A scan
    // pointed at a directory that moved would pass every assertion below over
    // an empty set — green carrying no information at all.
    expect(files.length, 'too few component sources — the scan is probably broken').toBeGreaterThan(
      120,
    );
    const withTypography = files.filter((file) =>
      /line-height|letter-spacing/.test(readFileSync(file, 'utf8')),
    );
    expect(
      withTypography.length,
      'no scanned file declares leading or tracking at all — the corpus is wrong',
    ).toBeGreaterThan(20);
  });

  it('declares leading and tracking only through --aui-leading-* / --aui-tracking-*', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const site = relative(REPO_ROOT, file).split('\\').join('/');
      for (const offender of findRawTypographyOffenders(readFileSync(file, 'utf8'))) {
        offenders.push(`${site}: ${offender}`);
      }
    }
    expect(
      offenders,
      `raw typography literals found:\n${offenders.join('\n')}\n\n` +
        'Use a rung: --aui-leading-tight (absorbs 1 / 1.2 / 1.25), -snug (1.3), ' +
        '-normal (1.4 / 1.5), -relaxed (1.55 / 1.6); --aui-tracking-tight (-0.02em, ' +
        'display and heading), -normal (0em), -wide (0.08em, the small-caps register), ' +
        '-eyebrow (0.16em). `inherit` and `normal` are allowed — they name no rhythm.',
    ).toEqual([]);
  });

  it('excludes component tests, and nothing else, from the scan', () => {
    // The exclusion is one rule, and it is load-bearing: eyebrow.test.ts quotes
    // its own stylesheet as an assertion string. Pinning it in both directions
    // means the exclusion cannot widen into "and also these other files".
    const all = catalogStyleSources();
    const excluded = all.filter((file) => !files.includes(file));
    expect(excluded.every((file) => file.endsWith('.test.ts'))).toBe(true);
    expect(excluded.length).toBeGreaterThan(0);
  });
});

/**
 * THE POSITIVE CONTROL, driven entirely by fixture strings.
 *
 * Nothing below touches a file on disk. Every branch of the matcher is armed
 * here — the longhands, the shorthand, the var() strip, the comment strip and
 * each allowed keyword — so a matcher that quietly stopped matching fails HERE
 * rather than reporting a clean corpus.
 */
describe('findRawTypographyOffenders (string inputs)', () => {
  it.each([
    ['a tokenised leading', '.x{line-height:var(--aui-leading-snug, 1.3);}'],
    ['a tokenised tracking', '.x{letter-spacing:var(--aui-tracking-wide, 0.08em);}'],
    ['a nested var() fallback', '.x{line-height:var(--aui-a, var(--aui-b, 1.5));}'],
    ['an inherited leading', '.x{line-height:inherit;}'],
    ['the normal keyword', '.x{letter-spacing:normal;}'],
    ['the font shorthand without a leading', '.x{font:inherit;}'],
    ['a raw value quoted in a comment', '.x{/* tight absorbs 1/1.2/1.25 */color:red;}'],
  ])('reports no violation for %s', (_label, src) => {
    expect(findRawTypographyOffenders(src)).toEqual([]);
  });

  it.each([
    ['a raw unitless leading', '.x{line-height:1.55;}', 'line-height: 1.55'],
    ['a raw leading of one', '.x{line-height:1;}', 'line-height: 1'],
    ['a raw pixel leading', '.x{line-height:20px;}', 'line-height: 20px'],
    ['a raw tracking', '.x{letter-spacing:0.05em;}', 'letter-spacing: 0.05em'],
    ['a negative raw tracking', '.x{letter-spacing:-0.02em;}', 'letter-spacing: -0.02em'],
    ['a leading hidden in the font shorthand', '.x{font:12px/1.5 sans-serif;}', 'font:12px/1.5 sans-serif'],
  ])('flags %s', (_label, src, expected) => {
    expect(findRawTypographyOffenders(src)).toEqual([expected]);
  });

  it('flags a real violation sitting beside a legitimate tokenised one', () => {
    const src = '.x{line-height:var(--aui-leading-tight, 1.2);letter-spacing:0.04em;}';
    expect(findRawTypographyOffenders(src)).toEqual(['letter-spacing: 0.04em']);
  });

  it('reports every offender in a file, not just the first', () => {
    const src = '.x{line-height:1.4;}.y{letter-spacing:0.02em;}';
    expect(findRawTypographyOffenders(src)).toEqual(['line-height: 1.4', 'letter-spacing: 0.02em']);
  });
});
