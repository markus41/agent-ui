import { describe, it, expect } from 'vitest';
import { contrastRatio } from '@ahling_dev/agent-ui-tokens';
import { readText, unwrapCssLayers } from './source-scan.js';

/**
 * Contrast, measured inside every THEME — the half `contrast.test.ts` cannot see.
 *
 * That guard reads `TOKEN_DEFAULTS`, which is the base rule only. Every value a
 * product actually renders lives in a `[data-theme='…']` block, and those were
 * unmeasured by construction: on 2026-08-18 the three ratified palettes landed
 * carrying two AA failures and CI reported green, because nothing in the repo
 * had ever read a theme block's colours.
 *
 * A guard that measures the defaults and not the shipped themes is a guard that
 * passes for the wrong reason.
 *
 * Theme text roles have no exception path. A source-system neutral that cannot
 * meet the role's contrast requirement remains available for fills or borders;
 * it does not become readable text by being allowlisted here.
 */

const css = unwrapCssLayers(readText('packages/tokens/src/root.css'));

/** WCAG AA for body text. */
const AA = 4.5;

/**
 * Text-ish tokens: the ones that can end up as words on a surface.
 *
 * `--aui-color-warning` is deliberately NOT here. It is a FILL role — judged
 * as a dot, badge or border against its own area — and measuring a fill as
 * text is what produced the 1.64:1 "failure" this guard first reported. The
 * legible text weight is `--aui-color-warning-text`, which IS measured, and
 * its two exceptions were deleted once it was added because they were fixed
 * rather than tolerated.
 */
const TEXT_TOKENS = [
  '--aui-text',
  '--aui-text-soft',
  '--aui-text-muted',
  '--aui-color-primary-text',
  '--aui-color-success',
  '--aui-color-danger',
  '--aui-color-warning-text',
  '--aui-color-info',
] as const;

/** The opaque grounds a theme paints. Alpha washes are excluded: a ratio
 *  against a translucent value is not a real measurement. */
const SURFACE_TOKENS = ['--aui-surface-base', '--aui-surface-raised'] as const;

/**
 * Every `[data-theme='name']` block that defines a PALETTE, merged in source
 * order.
 *
 * Palette, not every `[data-theme]` rule. The plain, unmedia'd
 * `[data-theme='system']` rule declares only `color-scheme: light dark` and
 * is skipped as before (no `--aui-` token to key on). Since U-162, though,
 * `root.css` also carries `@media (prefers-color-scheme: light) { [data-theme=
 * 'system'] { ... } }`, a token-for-token copy of the light block — and this
 * regex has no notion of `@media` nesting, so it matches that inner rule the
 * same way it matches any other theme block and folds it into `themes` under
 * the name `system`. That is intentional, not an accident this guard should
 * work around: `system`'s light half is measured here exactly like `light`
 * is, which is the whole point of the U-162 fix — the vacuity pin below now
 * names four themes, not three.
 */
function themeDeclarations(source: string): Map<string, Map<string, string>> {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const themes = new Map<string, Map<string, string>>();
  const rule = /\[data-theme=['"]([a-z]+)['"]\]\s*\{([^}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = rule.exec(withoutComments)) !== null) {
    const [, name, body] = match;
    // A block that declares no custom property is not a palette. Checked on the
    // BODY rather than by name, so a future colour-scheme-only theme is handled
    // without anyone remembering to add it to a list.
    if (body !== undefined && !body.includes('--aui-')) continue;
    // Both groups are mandatory in the pattern, but noUncheckedIndexedAccess
    // cannot know that. Skip rather than assert with `!`, so a future edit to
    // the regex degrades to "matched nothing" — which the vacuity pin catches —
    // instead of throwing at runtime inside a guard.
    if (name === undefined || body === undefined) continue;
    const declarations = themes.get(name) ?? new Map<string, string>();
    for (const decl of body.matchAll(/(--aui-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
      const [, token, value] = decl;
      if (token === undefined || value === undefined) continue;
      declarations.set(token, value.trim());
    }
    themes.set(name, declarations);
  }
  return themes;
}

const HEX = /^#[0-9a-f]{3,8}$/i;

const themes = themeDeclarations(css);

function measurable(theme: Map<string, string>, token: string): string | null {
  const value = theme.get(token);
  // Only opaque literals are measurable here. A var() reference or an rgba()
  // wash is reported as unmeasured rather than guessed at — a wrong ratio is
  // worse than an absent one.
  return value && HEX.test(value) ? value : null;
}

describe('theme contrast', () => {
  it('found the shipped themes', () => {
    // Vacuity pin: a regex that stopped matching would make every assertion
    // below pass over an empty set. Four: the three ratified PALETTES plus
    // `system`, whose light half (the `@media (prefers-color-scheme: light)`
    // copy, U-162) is a real palette now — its dark half still carries none
    // of its own and is covered separately, by the colour-scheme coverage
    // test at the bottom of this file.
    expect([...themes.keys()].sort()).toEqual(['dark', 'light', 'system', 'truedark']);
  });

  it('measures a real number of pairs', () => {
    let pairs = 0;
    for (const [, declarations] of themes) {
      for (const text of TEXT_TOKENS) {
        for (const surface of SURFACE_TOKENS) {
          if (measurable(declarations, text) && measurable(declarations, surface)) pairs++;
        }
      }
    }
    // Three themes x eight text tokens x two surfaces, minus whatever a theme
    // legitimately does not restate. Well under that is a parsing failure.
    expect(pairs, 'too few measurable pairs — the theme parser is probably broken').toBeGreaterThan(
      30,
    );
  });

  it('every text token clears AA on every surface its theme paints', () => {
    const failures: string[] = [];
    for (const [themeName, declarations] of themes) {
      for (const token of TEXT_TOKENS) {
        const fg = measurable(declarations, token);
        if (!fg) continue;
        for (const surfaceToken of SURFACE_TOKENS) {
          const bg = measurable(declarations, surfaceToken);
          if (!bg) continue;
          const ratio = contrastRatio(fg, bg);
          if (ratio >= AA) continue;
          failures.push(
            `${themeName}: ${token} ${fg} on ${surfaceToken} ${bg} = ${ratio.toFixed(2)}:1 (AA needs ${AA})`,
          );
        }
      }
    }
    expect(failures, `\n${failures.join('\n')}\n`).toEqual([]);
  });

});

describe('every theme the product can select resolves a colour scheme', () => {
  // REGRESSION, 2026-08-19. `root.css` mapped dark, light and truedark. The
  // installer's theme enum has FOUR values -- System, Light, Dark, TrueDark --
  // and writes the lower-cased name straight into `data-theme`, so `system`
  // matched the base rule but no `color-scheme` rule. It inherited `:root`'s
  // `color-scheme: dark`, and every `light-dark()` token resolved to its dark
  // half on a light OS. That is the DEFAULT setting, so it was the common case,
  // and nothing reported it.
  //
  // Asserted against the source stylesheet: `light-dark()` resolution is a
  // rendering behaviour no unit environment performs, so the check is that each
  // selectable theme HAS a colour scheme declared, which is the thing that was
  // missing.
  // Unwrapped, like the scan above: `themesWithColorScheme` walks
  // selector/body pairs, and the `@layer aui.tokens {` prelude otherwise
  // absorbs the first real rule's selector into its own without failing.
  const CSS = unwrapCssLayers(readText('packages/tokens/src/root.css'));

  /** Every theme a consuming product may write into `data-theme`. */
  const SELECTABLE_THEMES = ['dark', 'light', 'truedark', 'system'] as const;

  /** Theme names appearing in any `color-scheme` rule's selector list. */
  function themesWithColorScheme(css: string): Set<string> {
    const found = new Set<string>();
    // Selector list, then a body containing `color-scheme`. Comments are
    // stripped first: this file documents the bug in prose that names the very
    // selectors being matched, and four guards in this repo have already
    // matched their own documentation.
    const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of rules.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      if (!/color-scheme\s*:/.test(m[2] ?? '')) continue;
      for (const t of (m[1] ?? '').matchAll(/\[data-theme=['"]([a-z]+)['"]\]/g)) {
        found.add(t[1]!);
      }
    }
    return found;
  }

  it('declares a colour scheme for every selectable theme', () => {
    const mapped = themesWithColorScheme(CSS);
    const missing = SELECTABLE_THEMES.filter((t) => !mapped.has(t));
    expect(
      missing,
      'these themes match the base rule but no color-scheme rule, so every ' +
        'light-dark() token silently resolves to the root half: ' +
        missing.join(', '),
    ).toEqual([]);
  });

  it('gives system BOTH schemes on the plain rule, so dark stays the default', () => {
    // This is the FIRST `[data-theme='system']` match in source order — the
    // plain, unmedia'd rule, which is what still applies when the OS prefers
    // dark or states no preference at all. Its light-preferring sibling lives
    // inside `@media (prefers-color-scheme: light)` further down the file
    // (system-theme.test.ts covers that one, token for token against
    // `[data-theme='light']`) and does not touch this assertion, since the
    // plain rule is unambiguously the first match.
    const rules = CSS.replace(/\/\*[\s\S]*?\*\//g, '');
    const block = /\[data-theme=['"]system['"]\]\s*\{([^}]*)\}/.exec(rules)?.[1] ?? '';
    expect(block, 'no [data-theme="system"] rule found').not.toBe('');
    expect(block).toMatch(/color-scheme\s*:\s*light\s+dark/);
  });

  it('finds a real stylesheet — the check is not passing over an empty string', () => {
    expect(CSS.length).toBeGreaterThan(2000);
    expect(themesWithColorScheme(CSS).size).toBeGreaterThanOrEqual(4);
  });
});
