import { describe, it, expect } from 'vitest';
import { relativeLuminance, compositeOver } from '@ahling_dev/agent-ui-tokens';
import { readText, unwrapCssLayers } from './source-scan.js';

/**
 * Two properties of depth that only a per-theme reading can hold.
 *
 * **A scrim must DIM.** Neither overlay component had a scrim colour to reach
 * for -- only `--aui-opacity-overlay` -- so both painted the page's own
 * `--aui-surface-base` at 0.72. In the light theme that is a 72% PARCHMENT
 * wash: the backdrop BRIGHTENED the page it was there to push back, and the
 * content behind it landed at unreadable mid-contrast. The defect is invisible
 * to any check that reads the token in isolation, because 0.72 is a perfectly
 * ordinary opacity and `--aui-surface-base` is a perfectly ordinary colour.
 * It is only wrong as a PAIR, per theme, which is what this file measures:
 * composite the scrim over each surface that theme paints and require the
 * relative luminance not to rise. `truedark` is the boundary case and the
 * reason the comparison is `<=` rather than `<` -- nothing can darken #000000,
 * and the strict half of the assertion is carried by the raised surface, which
 * every theme including truedark must genuinely dim.
 *
 * **Every elevation rung needs a contact layer.** `-md` and `-lg` were a
 * single wide blur (`0 14px 34px`, `0 24px 60px`) with no tight stop under
 * them, which reads as haze rather than lift: in the 2026-09-07 audit the
 * dialog dissolved into fog and the drawer had no edge at all. A ladder is
 * checked per theme rather than once, because three of the four themes restate
 * the shadow set with their own colours and a restatement is exactly where one
 * rung silently loses its contact layer again.
 */

const css = unwrapCssLayers(readText('packages/tokens/src/root.css'));
const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

type Declarations = Map<string, string>;

/** name -> value for the first `selector { ... }` whose body declares a token. */
function block(selector: RegExp): Declarations {
  const found: Declarations = new Map();
  const match = selector.exec(withoutComments);
  for (const decl of (match?.[1] ?? '').matchAll(/(--aui-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    found.set(decl[1]!, decl[2]!.trim());
  }
  return found;
}

const base = block(/:root,\s*\[data-theme\]\s*\{([\s\S]*?)\n\}/);

/**
 * Every theme, with the base rule underneath it -- which is how a browser sees
 * a themed element, since the base rule targets `[data-theme]` as well as
 * `:root`. A theme that inherits the base ladder rather than restating it
 * (dark does) is therefore measured on the values it actually renders.
 */
const THEMES: Readonly<Record<string, Declarations>> = Object.fromEntries([
  ...(['light', 'dark', 'truedark', 'system'] as const).map(
    (name): [string, Declarations] => [
      name,
      new Map([
        ...base,
        ...block(new RegExp(`\\[data-theme='${name}'\\]\\s*\\{([^}]*--aui-[^}]*)\\}`)),
      ]),
    ],
  ),
  ['base', new Map(base)] as [string, Declarations],
]);

const SURFACES = ['--aui-surface-base', '--aui-surface-raised'] as const;

/** `#rrggbb` or `rgba(r, g, b, a)` -> the pair a compositor needs. */
function paint(value: string): { hex: string; alpha: number } {
  const rgba = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?\s*\)$/i.exec(value);
  if (rgba) {
    return {
      hex: `#${[rgba[1], rgba[2], rgba[3]]
        .map((c) => Number(c).toString(16).padStart(2, '0'))
        .join('')}`,
      alpha: rgba[4] === undefined ? 1 : Number(rgba[4]),
    };
  }
  if (/^#[0-9a-f]{6}$/i.test(value)) return { hex: value, alpha: 1 };
  throw new Error(`Expected an opaque hex or an rgba(), received "${value}"`);
}

describe('the scrim dims, in every theme', () => {
  it('found every theme -- the sweep is not empty', () => {
    expect(Object.keys(THEMES).sort()).toEqual(['base', 'dark', 'light', 'system', 'truedark']);
    for (const [name, declarations] of Object.entries(THEMES)) {
      expect(declarations.has('--aui-color-scrim'), `${name} declares no scrim`).toBe(true);
      for (const surface of SURFACES) {
        expect(declarations.has(surface), `${name} declares no ${surface}`).toBe(true);
      }
    }
  });

  it('never lightens a surface it covers, and genuinely darkens the raised one', () => {
    const failures: string[] = [];
    for (const [name, declarations] of Object.entries(THEMES)) {
      const scrim = paint(declarations.get('--aui-color-scrim')!);
      for (const surfaceToken of SURFACES) {
        const ground = paint(declarations.get(surfaceToken)!);
        const before = relativeLuminance(ground.hex);
        const after = relativeLuminance(compositeOver(scrim.hex, ground.hex, scrim.alpha));
        if (after > before) {
          failures.push(
            `${name}: scrim over ${surfaceToken} raises luminance ${before.toFixed(4)} -> ` +
              `${after.toFixed(4)} -- it brightens the page it should push back`,
          );
        }
        // The strict half. Every theme paints a raised surface above pure
        // black, so every theme must dim it; requiring this of the BASE
        // surface too would fail truedark for the one honest reason.
        if (surfaceToken === '--aui-surface-raised' && after >= before) {
          failures.push(`${name}: scrim does not dim ${surfaceToken} at all`);
        }
      }
    }
    expect(failures, `\n${failures.join('\n')}\n`).toEqual([]);
  });

  it('is dark and near-neutral in every theme, not a tinted sheet', () => {
    for (const [name, declarations] of Object.entries(THEMES)) {
      const scrim = paint(declarations.get('--aui-color-scrim')!);
      expect(relativeLuminance(scrim.hex), `${name}: the scrim colour is not dark`).toBeLessThan(0.05);
      const channels = [1, 3, 5].map((i) => Number.parseInt(scrim.hex.slice(i, i + 2), 16));
      expect(
        Math.max(...channels) - Math.min(...channels),
        `${name}: the scrim is a saturated colour, not a slightly desaturated dark`,
      ).toBeLessThanOrEqual(24);
      expect(scrim.alpha).toBeGreaterThanOrEqual(0.5);
      expect(scrim.alpha).toBeLessThan(1);
    }
  });

  it('ships a blur token so a host can decline the cost and still get the dimming', () => {
    expect(base.get('--aui-backdrop-blur')).toMatch(/^\d+px$/);
  });
});

describe('the elevation ladder has a contact layer on every rung', () => {
  /** Top-level comma-separated shadow layers. */
  function layers(value: string): string[] {
    const out: string[] = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < value.length; i++) {
      if (value[i] === '(') depth++;
      else if (value[i] === ')') depth--;
      else if (value[i] === ',' && depth === 0) {
        out.push(value.slice(start, i).trim());
        start = i + 1;
      }
    }
    out.push(value.slice(start).trim());
    return out;
  }

  /**
   * The blur radius -- the third length in `x y blur [spread] colour`.
   *
   * The colour is removed first rather than matched around: a zero offset is
   * written `0` with no unit, so a `\d+px` scan silently skips it and reads
   * the SPREAD as the blur, which is the kind of off-by-one that makes a
   * guard report a number confidently and wrongly.
   */
  function blurOf(layer: string): number {
    const geometry = layer
      .replace(/(?:rgba?|hsla?|color-mix|var)\([^)]*\)|#[0-9a-f]{3,8}\b/gi, ' ')
      .replace(/\binset\b/gi, ' ')
      .trim();
    const lengths = geometry.split(/\s+/).filter(Boolean).map(Number.parseFloat);
    expect(
      lengths.length,
      `expected x/y/blur lengths in shadow layer "${layer}", parsed "${geometry}"`,
    ).toBeGreaterThanOrEqual(3);
    expect(lengths.every(Number.isFinite), `unparsable length in "${layer}"`).toBe(true);
    return lengths[2]!;
  }

  const LADDER = ['--aui-shadow-sm', '--aui-shadow-md', '--aui-shadow-lg'] as const;

  it('every theme resolves the whole ladder, xs included', () => {
    for (const [name, declarations] of Object.entries(THEMES)) {
      for (const token of [...LADDER, '--aui-shadow-xs', '--aui-elevation-hover'] as const) {
        expect(declarations.has(token), `${name} resolves no ${token}`).toBe(true);
      }
    }
  });

  it('sm, md and lg are two-layer, with a tight contact stop under the ambient one', () => {
    const failures: string[] = [];
    for (const [name, declarations] of Object.entries(THEMES)) {
      for (const token of LADDER) {
        const parts = layers(declarations.get(token)!);
        if (parts.length < 2) {
          failures.push(`${name}: ${token} is a single ${blurOf(parts[0]!)}px blur -- haze, not lift`);
          continue;
        }
        const contact = blurOf(parts[0]!);
        const ambient = blurOf(parts[parts.length - 1]!);
        if (contact > 3) failures.push(`${name}: ${token}'s first layer blurs ${contact}px -- not a contact shadow`);
        if (ambient <= contact) failures.push(`${name}: ${token} has no wider ambient layer`);
      }
    }
    expect(failures, `\n${failures.join('\n')}\n`).toEqual([]);
  });

  it('xs is the resting rung -- lighter than sm, and a contact stop on its own', () => {
    for (const [name, declarations] of Object.entries(THEMES)) {
      const xs = layers(declarations.get('--aui-shadow-xs')!);
      expect(xs.length, `${name}: xs should be one contact layer`).toBe(1);
      expect(blurOf(xs[0]!), `${name}: xs blurs too far to be a resting rung`).toBeLessThanOrEqual(3);
      const smAmbient = blurOf(layers(declarations.get('--aui-shadow-sm')!).at(-1)!);
      expect(blurOf(xs[0]!), `${name}: xs is not below sm`).toBeLessThan(smAmbient);
    }
  });

  it('the hover lift sits between sm and md, layered the same way', () => {
    for (const [name, declarations] of Object.entries(THEMES)) {
      const hover = layers(declarations.get('--aui-elevation-hover')!);
      expect(hover.length, `${name}: the hover lift is not layered`).toBeGreaterThanOrEqual(2);
      const hoverAmbient = blurOf(hover.at(-1)!);
      const smAmbient = blurOf(layers(declarations.get('--aui-shadow-sm')!).at(-1)!);
      const mdAmbient = blurOf(layers(declarations.get('--aui-shadow-md')!).at(-1)!);
      expect(hoverAmbient, `${name}: hover lift is not above sm`).toBeGreaterThan(smAmbient);
      expect(hoverAmbient, `${name}: hover lift is not below md`).toBeLessThan(mdAmbient);
    }
  });

  it('the ring resolves through line-strong rather than repeating a literal', () => {
    // So a theme that restates its hairline restates the ring with it. The
    // fallback still has to agree with the contract, which adapters.test.ts
    // holds; here the point is only that the indirection survives.
    expect(base.get('--aui-shadow-ring')).toContain('var(--aui-line-strong');
  });
});
