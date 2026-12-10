import { describe, it, expect } from 'vitest';
import { contrastRatio, compositeOver, meetsNonTextAA } from '@ahling_dev/agent-ui-tokens';
import { readText, unwrapCssLayers } from './source-scan.js';

/**
 * WCAG 1.4.11 for every BOUNDARY token, in every theme, on every ground.
 *
 * `theme-contrast.test.ts` measures the tokens that end up as WORDS at 4.5:1.
 * Nothing measured the tokens that end up as EDGES, and the package had no
 * non-text threshold to measure them with -- so the light theme shipped every
 * UI boundary below the 3:1 floor and CI was green:
 *
 *     --aui-line-subtle  #d8cfbc              1.44:1 on base, 1.55:1 on raised
 *     --aui-line-strong  rgba(29,42,58,0.28)  1.75:1 / 1.77:1
 *     --aui-palette-border at its 42% mix     1.23 (warning) 1.59 (primary) 1.87 (success)
 *
 * Those numbers are why a card, an input, a select and a table all had no
 * perceptible edge on parchment. They are re-derived by this file rather than
 * quoted: every ratio below comes from `contrastRatio()` in this repo's own
 * `packages/tokens/src/contrast.ts`, run over the values parsed out of
 * `root.css`.
 *
 * **Why a translucent token needs compositing.** `rgba(...)` and
 * `color-mix(..., transparent)` have no ratio of their own; only what they
 * composite to over the surface behind them does, and that is a different
 * number on every ground the theme composites. Measuring the literal is how a
 * translucent boundary passes a check it does not meet,
 * so the resolver below carries an alpha through `var()`, `light-dark()` and
 * `color-mix()` and hands `compositeOver` the coverage it actually paints.
 *
 * **What is deliberately NOT held to 3:1.** `--aui-line-hairline` -- the
 * decorative rung, exempt under 1.4.11, which governs boundaries needed to
 * IDENTIFY a component or a state and not ornament. The exemption is asserted
 * in BOTH directions at the bottom of this file: hairline must exist in every
 * theme AND must still be below the floor. A hairline that quietly converged
 * on `line-subtle` would leave the system with no decorative rung and this
 * guard would never say so.
 */

const css = unwrapCssLayers(readText('packages/tokens/src/root.css'));

/** The tokens that draw a control boundary. Each must clear 3:1. */
const BOUNDARY_TOKENS = [
  '--aui-line-subtle',
  '--aui-line-strong',
  '--aui-palette-border',
] as const;

/** The decorative rung 1.4.11 exempts. Asserted separately, both ways. */
const DECORATIVE_TOKEN = '--aui-line-hairline';

/**
 * The opaque grounds a boundary is actually painted on.
 *
 * NOT just `--aui-surface-base` and `--aui-surface-raised`. Every theme
 * also ships two translucent washes (`--aui-surface-soft` and
 * `--aui-surface-strong`) that components lay over those two, and the
 * composite is a real, rendered ground: the browser sweep in
 * `tools/visual/non-text-contrast.spec.ts` found AppHost's panels sitting on
 * `#1c1c1c` — truedark's raised surface under a soft wash, which is neither
 * of the two named surfaces and is the ground where a line's contrast is
 * WORST. A guard that measured only the two named surfaces passed a value the
 * browser then failed, which is the exact shape of a model agreeing with
 * itself instead of with the renderer.
 *
 * `--aui-surface-sunken` is here for the same reason the washes are. It is a
 * FILL-only role — a recess is a luminance step and no usable step reaches 3:1
 * against the surface it is cut into — but a well is IDENTIFIED by its edge,
 * and that edge is a boundary painted on a ground that is neither `base` nor
 * `raised`. Measuring it is what makes "fill-only" a bounded claim rather than
 * an exemption: the fill is excused, the line on top of it is not.
 */
const GROUND_TOKENS = [
  '--aui-surface-base',
  '--aui-surface-raised',
  '--aui-surface-sunken',
] as const;
const WASH_TOKENS = ['--aui-surface-soft', '--aui-surface-strong'] as const;

/** WCAG 2.1 SC 1.4.11. */
const NON_TEXT_AA = 3;

type Declarations = Map<string, string>;

/** Depth-tracked top-level {selector, body} rules, comments removed. */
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

function declarationsIn(body: string): Declarations {
  const found: Declarations = new Map();
  for (const decl of body.matchAll(/(--aui-[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    found.set(decl[1]!, decl[2]!.trim());
  }
  return found;
}

const rules = topLevelRules(css);

/** The `:root, [data-theme]` rule -- found by content, like the other guards. */
const baseDeclarations = declarationsIn(
  rules.find((rule) => /--aui-surface-base\s*:/.test(rule.body))?.body ?? '',
);

function blockFor(pattern: RegExp): Declarations {
  // `[^}]*` is safe here and depth tracking is not: the rule bodies this looks
  // for contain no nested braces, and `topLevelRules` has already folded the
  // @media wrapper into ONE body -- so the system-light copy is found inside
  // that body by the same pattern, which is what the `system` theme below is.
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const match = pattern.exec(source);
  return declarationsIn(match?.[1] ?? '');
}

/**
 * Every theme whose boundaries a product can render, INCLUDING the base rule.
 *
 * `base` is this library's own untagged default (`root.css` header: the three
 * `[data-theme]` blocks are the ratified product palettes, the base rule is
 * not moved to one). A host that ships `root.css` and sets no `data-theme`
 * renders it, and the widget document pins it (`widget-csp.test.ts:93`), so
 * leaving it out would exempt the set most likely to be seen un-themed.
 */
// Each pattern demands a `--aui-` declaration in the body. Without that,
// `[data-theme='light']` and `[data-theme='truedark']` both match their
// `color-scheme` rule first -- which declares no token -- and every theme
// would be measured as an empty set that inherits the base rule.
const THEMES: Readonly<Record<string, Declarations>> = {
  base: baseDeclarations,
  light: blockFor(/\[data-theme='light'\]\s*\{([^}]*--aui-[^}]*)\}/),
  dark: blockFor(/\[data-theme='dark'\]\s*\{([^}]*--aui-[^}]*)\}/),
  truedark: blockFor(/\[data-theme='truedark'\]\s*\{([^}]*--aui-[^}]*)\}/),
  // The `@media (prefers-color-scheme: light)` copy. `system-theme.test.ts`
  // proves it is token-for-token identical to `light`; measured here anyway,
  // because "identical to a block that was never measured" is not a proof.
  system: blockFor(/\[data-theme='system'\]\s*\{([^}]*--aui-[^}]*)\}/),
};

/** The five role palettes plus the neutral one the base/theme rules declare. */
const PALETTES = ['neutral', 'primary', 'success', 'danger', 'warning', 'info'] as const;

const paletteBlocks = new Map<string, Declarations>(
  PALETTES.filter((name) => name !== 'neutral').map((name) => [
    name,
    blockFor(new RegExp(`\\[data-palette='${name}'\\]\\s*\\{([^}]*)\\}`)),
  ]),
);

/** A colour and the coverage it is painted at. Alpha 1 is an opaque literal. */
type Paint = { readonly hex: string; readonly alpha: number };

/** Splits `a, b(c, d), e` on top-level commas only. */
function splitArguments(source: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    else if (ch === ',' && depth === 0) {
      parts.push(source.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(source.slice(start).trim());
  return parts;
}

/** The body of `name(...)` when `value` is exactly that call, else null. */
function callBody(value: string, name: string): string | null {
  if (!value.toLowerCase().startsWith(`${name}(`)) return null;
  let depth = 0;
  for (let i = value.indexOf('('); i < value.length; i++) {
    if (value[i] === '(') depth++;
    else if (value[i] === ')') {
      depth--;
      if (depth === 0) {
        // Only a value that is nothing BUT this call -- a trailing token would
        // mean a shorthand this resolver has no business guessing at.
        return value.slice(i + 1).trim() === '' ? value.slice(value.indexOf('(') + 1, i) : null;
      }
    }
  }
  return null;
}

function expandHex(hex: string): string {
  const body = hex.slice(1);
  return body.length === 3
    ? `#${body.split('').map((c) => c + c).join('')}`
    : `#${body.slice(0, 6)}`;
}

/**
 * Resolves a declared value to the colour and coverage a browser paints.
 *
 * `scheme` decides which half of a `light-dark()` pair applies, which is the
 * same decision `root.css`'s `color-scheme` rules make: light for the light
 * and system-under-light blocks, dark for everything else (the base rule is
 * `color-scheme: dark`, pinned by `token-contract.test.ts:136`).
 */
function resolvePaint(
  value: string,
  declarations: Declarations,
  scheme: 'light' | 'dark',
  depth = 0,
): Paint {
  if (depth > 8) throw new Error(`Token reference cycle while resolving "${value}"`);
  const trimmed = value.trim();

  const varBody = callBody(trimmed, 'var');
  if (varBody !== null) {
    const [name, ...rest] = splitArguments(varBody);
    const referenced = declarations.get(name!.trim());
    const next = referenced ?? rest.join(', ');
    if (!next) throw new Error(`${name} has neither a declaration nor a fallback`);
    return resolvePaint(next, declarations, scheme, depth + 1);
  }

  const lightDark = callBody(trimmed, 'light-dark');
  if (lightDark !== null) {
    const [lightHalf, darkHalf] = splitArguments(lightDark);
    return resolvePaint(scheme === 'light' ? lightHalf! : darkHalf!, declarations, scheme, depth + 1);
  }

  const mix = callBody(trimmed, 'color-mix');
  if (mix !== null) {
    const [space, first, second] = splitArguments(mix);
    if (space?.trim() !== 'in srgb') throw new Error(`Unsupported mix space in "${trimmed}"`);
    const weight = /(\d+(?:\.\d+)?)%\s*$/.exec(first ?? '');
    if (!weight || second?.trim() !== 'transparent') {
      throw new Error(`Only "color-mix(in srgb, X N%, transparent)" is modelled here: "${trimmed}"`);
    }
    const inner = resolvePaint(first!.slice(0, weight.index).trim(), declarations, scheme, depth + 1);
    return { hex: inner.hex, alpha: inner.alpha * (Number(weight[1]) / 100) };
  }

  const rgba = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/i.exec(trimmed);
  if (rgba) {
    const [r, g, b] = [rgba[1], rgba[2], rgba[3]].map((n) => Math.round(Number(n)));
    return {
      hex: `#${[r, g, b].map((c) => c!.toString(16).padStart(2, '0')).join('')}`,
      alpha: rgba[4] === undefined ? 1 : Number(rgba[4]),
    };
  }

  if (/^#[0-9a-f]{3,8}$/i.test(trimmed)) return { hex: expandHex(trimmed), alpha: 1 };

  throw new Error(`Unresolvable colour value "${trimmed}"`);
}

/** The declarations in force for one palette under one theme, base included. */
function scopeFor(themeName: string, palette: string): Declarations {
  const merged: Declarations = new Map(baseDeclarations);
  for (const [token, value] of THEMES[themeName]!) merged.set(token, value);
  if (palette !== 'neutral') {
    for (const [token, value] of paletteBlocks.get(palette)!) merged.set(token, value);
  }
  return merged;
}

function schemeFor(themeName: string): 'light' | 'dark' {
  return themeName === 'light' || themeName === 'system' ? 'light' : 'dark';
}

/** Every (theme, palette, token, ground) cell this guard measures. */
type Measurement = {
  readonly label: string;
  readonly token: string;
  /** The boundary as it renders -- alpha already composited over `ground`. */
  readonly composited: string;
  readonly ground: string;
  readonly ratio: number;
};

/** Every opaque ground a theme composites: two surfaces, each also washed. */
function groundsFor(scope: Declarations, scheme: 'light' | 'dark'): { label: string; hex: string }[] {
  const grounds: { label: string; hex: string }[] = [];
  for (const surfaceToken of GROUND_TOKENS) {
    const surface = resolvePaint(scope.get(surfaceToken)!, scope, scheme);
    grounds.push({ label: surfaceToken, hex: surface.hex });
    for (const washToken of WASH_TOKENS) {
      const wash = resolvePaint(scope.get(washToken)!, scope, scheme);
      grounds.push({
        label: `${surfaceToken} under ${washToken}`,
        hex: compositeOver(wash.hex, surface.hex, wash.alpha),
      });
    }
  }
  return grounds;
}

function measure(tokens: readonly string[]): Measurement[] {
  const out: Measurement[] = [];
  for (const themeName of Object.keys(THEMES)) {
    const scheme = schemeFor(themeName);
    for (const palette of PALETTES) {
      const scope = scopeFor(themeName, palette);
      // Only --aui-palette-border varies by palette; measuring the two line
      // tokens once per palette would report the same number six times and
      // make the cell count lie about coverage.
      const applicable = tokens.filter(
        (token) => palette === 'neutral' || token === '--aui-palette-border',
      );
      for (const token of applicable) {
        const declared = scope.get(token);
        if (declared === undefined) continue;
        const paint = resolvePaint(declared, scope, scheme);
        for (const ground of groundsFor(scope, scheme)) {
          const composited = compositeOver(paint.hex, ground.hex, paint.alpha);
          out.push({
            label: `${themeName}/${palette}: ${token} ${declared} on ${ground.label} ${ground.hex}`,
            token,
            composited,
            ground: ground.hex,
            ratio: contrastRatio(composited, ground.hex),
          });
        }
      }
    }
  }
  return out;
}

const boundaryMeasurements = measure(BOUNDARY_TOKENS);

describe('non-text contrast (WCAG 1.4.11) for every boundary token', () => {
  it('found every theme and every palette -- the sweep is not empty', () => {
    // Vacuity pin, in the shape the rest of this suite uses. A regex that
    // stopped matching would make the assertions below pass over nothing,
    // which is the exact failure mode this whole file was written to end.
    for (const [name, declarations] of Object.entries(THEMES)) {
      expect(declarations.size, `theme "${name}" parsed no declarations`).toBeGreaterThan(0);
    }
    for (const palette of PALETTES) {
      if (palette === 'neutral') continue;
      expect(
        paletteBlocks.get(palette)!.has('--aui-palette-border'),
        `[data-palette='${palette}'] declares no --aui-palette-border`,
      ).toBe(true);
    }
    // 5 themes x (2 line tokens + 6 palette-border values) x 9 grounds = 360.
    // Nine grounds, not three: each of base/raised/sunken also under each of
    // the two washes.
    expect(boundaryMeasurements.length).toBe(360);
  });

  it('every boundary token clears 3:1 on both grounds in every theme', () => {
    const failures = boundaryMeasurements
      .filter((m) => m.ratio < NON_TEXT_AA)
      .map((m) => `${m.label} = ${m.ratio.toFixed(2)}:1 (1.4.11 needs ${NON_TEXT_AA})`);
    expect(failures, `\n${failures.join('\n')}\n`).toEqual([]);
  });

  it('agrees with the package predicate rather than re-deriving the threshold', () => {
    // The threshold lives in ONE place. A guard that spells `>= 3` itself can
    // drift from `meetsNonTextAA` -- the value shipped to consumers -- without
    // either side going red, and then the published predicate and the gate
    // disagree about what the system promises.
    for (const measurement of boundaryMeasurements) {
      expect(
        meetsNonTextAA(measurement.composited, measurement.ground),
        `${measurement.label} = ${measurement.ratio.toFixed(2)}:1`,
      ).toBe(measurement.ratio >= NON_TEXT_AA);
    }
  });

  it('keeps line-strong at or above line-subtle -- the ladder still means something', () => {
    for (const themeName of Object.keys(THEMES)) {
      const scope = scopeFor(themeName, 'neutral');
      const scheme = schemeFor(themeName);
      const ground = resolvePaint(scope.get('--aui-surface-base')!, scope, scheme);
      const ratioOf = (token: string) => {
        const paint = resolvePaint(scope.get(token)!, scope, scheme);
        return contrastRatio(compositeOver(paint.hex, ground.hex, paint.alpha), ground.hex);
      };

      expect(
        ratioOf('--aui-line-strong'),
        `${themeName}: line-strong must be at least as strong as line-subtle`,
      ).toBeGreaterThanOrEqual(ratioOf('--aui-line-subtle'));
    }
  });
});

describe('the decorative rung 1.4.11 exempts', () => {
  it('exists in every theme', () => {
    for (const themeName of Object.keys(THEMES)) {
      expect(
        scopeFor(themeName, 'neutral').has(DECORATIVE_TOKEN),
        `theme "${themeName}" declares no ${DECORATIVE_TOKEN}`,
      ).toBe(true);
    }
  });

  it('is still BELOW the floor, so the system keeps a real ornament rung', () => {
    // Asserted in both directions on purpose, like theme-contrast's allowlist.
    // If hairline ever converged on line-subtle the exemption would be
    // meaningless and every ornament would be drawn as a control boundary --
    // a silent regression that only this direction of the assertion catches.
    const measurements = measure([DECORATIVE_TOKEN]);
    expect(measurements.length).toBe(45);
    const clearing = measurements.filter((m) => m.ratio >= NON_TEXT_AA);
    expect(
      clearing.map((m) => `${m.label} = ${m.ratio.toFixed(2)}:1`),
      'a decorative hairline at or above 3:1 is a control boundary wearing the wrong name',
    ).toEqual([]);
  });

  it('is not one of the tokens held to the floor', () => {
    expect(BOUNDARY_TOKENS as readonly string[]).not.toContain(DECORATIVE_TOKEN);
  });
});
