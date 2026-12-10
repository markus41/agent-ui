import { describe, it, expect } from 'vitest';
import { AUI_TOKENS, TOKEN_DEFAULTS } from '@ahling_dev/agent-ui-tokens';
import { readText, findCssDeclarations, unwrapCssLayers } from './source-scan.js';

/**
 * Read through the `@layer aui.tokens { ... }` wrapper. Without this every
 * assertion below sees exactly one top-level rule — the wrapper — and the base
 * rule stops existing as far as this file is concerned.
 */
const css = unwrapCssLayers(readText('packages/tokens/src/root.css'));

/**
 * Split CSS into top-level {selector, body} rules. Depth-tracked rather than a
 * flat regex, so an @media block's nested rules stay inside its own body
 * instead of being mistaken for separate top-level rules (and, symmetrically,
 * a naive regex never mistakes the @media wrapper's braces for a rule end).
 */
function topLevelRules(source: string): { selector: string; body: string }[] {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: { selector: string; body: string }[] = [];
  let depth = 0;
  let selectorStart = 0;
  let bodyStart = -1;
  for (let i = 0; i < withoutComments.length; i++) {
    const ch = withoutComments[i];
    if (ch === '{') {
      if (depth === 0) bodyStart = i + 1;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        rules.push({
          selector: withoutComments.slice(selectorStart, bodyStart - 1).trim(),
          body: withoutComments.slice(bodyStart, i),
        });
        selectorStart = i + 1;
      }
    }
  }
  return rules;
}

function selectorList(selector: string): string[] {
  return selector.split(',').map((s) => s.trim());
}

const rules = topLevelRules(css);

// The base rule is identified by content (it declares --aui-surface-base),
// not by position, so this still finds it if the file gets reordered.
//
// NB: this is `rules.find(...)` — the FIRST top-level rule (in file order)
// whose body text contains `--aui-surface-base:`. `topLevelRules` treats an
// `@media` block as one rule whose body is its full nested text, so a future
// `@media` block placed earlier in the file that itself redeclares
// `--aui-surface-base` would match this regex and win, silently replacing
// the real `:root, [data-theme]` rule as `baseRule`.
// That would not pass silently, though — the very next assertion checks
// `selectorList(baseRule!.selector)` for a bare `[data-theme]` entry, which
// an `@media (...)` prelude doesn't have, so this fails loud rather than
// silent. No such block exists today; this is a comment, not a fix.
const baseRule = rules.find((r) => /--aui-surface-base\s*:/.test(r.body));

function themeRule(theme: string) {
  return rules.find((r) =>
    selectorList(r.selector).some((s) => new RegExp(`^\\[data-theme=['"]${theme}['"]\\]$`).test(s)) &&
    /--aui-[a-z0-9-]+\s*:/i.test(r.body),
  );
}

describe('token contract guard', () => {
  it('root.css declares every token in the contract', () => {
    const declared = findCssDeclarations(css);
    const missing = AUI_TOKENS.filter((t) => !declared.has(t));
    expect(missing, `undeclared tokens: ${missing.join(', ')}`).toEqual([]);
  });

  it('root.css declares no token absent from the contract', () => {
    const declared = [...findCssDeclarations(css)].filter((n) => n.startsWith('--aui-'));
    const extra = declared.filter((n) => !(AUI_TOKENS as readonly string[]).includes(n));
    expect(extra, `undeclared in contract.ts: ${extra.join(', ')}`).toEqual([]);
  });

  it('the base rule (the one declaring --aui-surface-base) has a bare [data-theme] in its selector list', () => {
    // The :root trap — a var() inside a custom property resolves where it is
    // DECLARED. A base rule scoped to :root alone would freeze every alias at
    // the default theme; a themed descendant would change nothing. Checking
    // selector-LIST membership (not substring match) is what actually proves
    // the base rule targets the themed element, not just that the string
    // "[data-theme=" appears somewhere in the file.
    expect(baseRule, 'no top-level rule declares --aui-surface-base').toBeDefined();
    expect(selectorList(baseRule!.selector)).toContain('[data-theme]');
  });

  it.each(['light', 'dark', 'truedark'] as const)(
    "the [data-theme='%s'] block actually redeclares at least one --aui- token",
    (theme) => {
      const rule = themeRule(theme);
      expect(rule, `no top-level rule with selector [data-theme='${theme}']`).toBeDefined();
      const declaredInTheme = [...findCssDeclarations(rule!.body)].filter((n) => n.startsWith('--aui-'));
      expect(declaredInTheme.length, `[data-theme='${theme}'] declares no --aui- token`).toBeGreaterThan(0);
    },
  );

  it('does not reset the token cascade on a branded surface', () => {
    // inherit-host is meaningful only when host tokens can flow through the
    // shell. A complete token block on [data-brand-strength] shadowed those
    // values before this guard existed, so test the absence as deliberately as
    // the old guard tested the presence.
    expect(selectorList(baseRule!.selector)).not.toContain('[data-brand-strength]');
    for (const rule of rules) {
      expect(selectorList(rule.selector)).not.toContain("[data-theme='light'] [data-brand-strength]");
      expect(selectorList(rule.selector)).not.toContain("[data-theme='dark'] [data-brand-strength]");
      expect(selectorList(rule.selector)).not.toContain("[data-theme='truedark'] [data-brand-strength]");
    }
  });

  it('recomputes only derived space/type tokens on a branded surface', () => {
    const localRule = rules.find((rule) => selectorList(rule.selector).includes('[data-brand-strength]'));
    expect(localRule, 'no shell-local derived token rule').toBeDefined();
    const localTokens = [...findCssDeclarations(localRule!.body)]
      .filter((name) => name.startsWith('--aui-'))
      .sort();
    expect(localTokens).toEqual([
      '--aui-fs-body',
      '--aui-fs-caption',
      '--aui-fs-display',
      '--aui-fs-eyebrow',
      '--aui-fs-heading',
      '--aui-fs-title',
      '--aui-fs-title-lg',
      '--aui-space-1',
      '--aui-space-10',
      '--aui-space-2',
      '--aui-space-3',
      '--aui-space-4',
      '--aui-space-5',
      '--aui-space-6',
      '--aui-space-7',
      '--aui-space-8',
      '--aui-space-9',
    ]);
    expect(localRule!.body).toContain('var(--aui-density, 1)');
    expect(localRule!.body).toContain('var(--aui-text-scale, 1)');
  });

  it('recomputes EVERY multiplier-derived token on a branded surface, none omitted', () => {
    // The list above is exhaustive by hand, which is exactly how a token added
    // to the base rule gets left out of this one: it would still resolve, but
    // frozen at the ROOT's density or text-scale, so a compact branded shell
    // would show a 128px gutter beside a 27px one -- the var()-resolves-where-
    // declared trap root.css's header documents, in the one place it is
    // easiest to reintroduce. Derived from TOKEN_DEFAULTS rather than typed,
    // so the two halves cannot disagree.
    const localRule = rules.find((rule) => selectorList(rule.selector).includes('[data-brand-strength]'));
    const localTokens = new Set(
      [...findCssDeclarations(localRule!.body)].filter((name) => name.startsWith('--aui-')),
    );
    const multiplierDerived = AUI_TOKENS.filter(
      (token) =>
        TOKEN_DEFAULTS[token].includes('var(--aui-density') ||
        TOKEN_DEFAULTS[token].includes('var(--aui-text-scale'),
    );
    expect(multiplierDerived.length, 'no multiplier-derived token found at all').toBeGreaterThan(10);
    const missing = multiplierDerived.filter((token) => !localTokens.has(token));
    expect(
      missing,
      `these freeze at the root's multipliers on a branded shell: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('maps every declared data-theme to the color-scheme light-dark() reads', () => {
    expect(css).toMatch(/:root,\s*\[data-theme='dark'\],\s*\[data-theme='truedark'\]\s*\{\s*color-scheme:\s*dark;/);
    expect(css).toMatch(/\[data-theme='light'\]\s*\{\s*color-scheme:\s*light;/);
  });

  it('honours forced-colors', () => {
    expect(css).toMatch(/@media\s*\(forced-colors:\s*active\)/);
  });

  it('base rule values match TOKEN_DEFAULTS exactly, token by token', () => {
    // Guards against the drift this test file is named for: a value edited in
    // contract.ts (or root.css) without the other side following. Reads only
    // the base rule's body, so a mismatched override further down the file
    // (a theme block, a media query) can't hide a base-rule mismatch or fake
    // a pass.
    expect(baseRule, 'no top-level rule declares --aui-surface-base').toBeDefined();
    const declaredValues = new Map(
      [...baseRule!.body.matchAll(/(--aui-[a-z0-9-]+)\s*:\s*([^;]+);/gi)].map((m) => [m[1]!, m[2]!.trim()]),
    );
    // Whitespace-normalised on both sides before comparing: a formatter
    // wrapping a long value (e.g. --aui-fs-body's calc(clamp(...))) across
    // lines changes only whitespace, not the value, and shouldn't read as
    // drift.
    const normalize = (value: string | undefined) => value?.replace(/\s+/g, ' ').trim();
    const mismatches = AUI_TOKENS.filter(
      (token) => normalize(declaredValues.get(token)) !== normalize(TOKEN_DEFAULTS[token]),
    ).map((token) => `${token}: root.css="${declaredValues.get(token)}" contract.ts="${TOKEN_DEFAULTS[token]}"`);
    expect(mismatches, mismatches.join('\n')).toEqual([]);
  });

  it('no --aui- token name mentions a hue — roles only, colour names lie once themed', () => {
    const hueWords = [
      'cyan', 'teal', 'amber', 'violet', 'red', 'green', 'blue', 'orange', 'purple', 'pink', 'yellow',
    ];
    const offenders = AUI_TOKENS.filter((token) =>
      hueWords.some((hue) => token.toLowerCase().includes(hue)),
    );
    expect(offenders, `hue-named tokens: ${offenders.join(', ')}`).toEqual([]);
  });
});
