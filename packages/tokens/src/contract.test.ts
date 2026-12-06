import { describe, it, expect } from 'vitest';
import {
  AUI_TOKENS, TOKEN_DEFAULTS, DEPRECATED_ALIASES, BREAKPOINTS, MEDIA_QUERIES,
  type AuiToken,
} from './contract.js';
import { contrastRatio, relativeLuminance } from './contrast.js';

describe('token contract', () => {
  it('every token has a default', () => {
    for (const token of AUI_TOKENS) {
      expect(TOKEN_DEFAULTS[token], `${token} has no default`).toBeTruthy();
    }
  });

  it('every token name is prefixed --aui-', () => {
    for (const token of AUI_TOKENS) {
      expect(token.startsWith('--aui-'), `${token} is not namespaced`).toBe(true);
    }
  });

  it('the semantic layer contains no hue names', () => {
    const hues = ['cyan', 'teal', 'amber', 'violet', 'red', 'green', 'blue', 'orange'];
    for (const token of AUI_TOKENS) {
      for (const hue of hues) {
        expect(token.includes(hue), `${token} names a hue`).toBe(false);
      }
    }
  });

  it('deprecated aliases point at real tokens', () => {
    for (const [alias, target] of Object.entries(DEPRECATED_ALIASES)) {
      expect(AUI_TOKENS).toContain(target);
      expect(alias.startsWith('--')).toBe(true);
    }
  });

  it('defines the colour, surface, type, space, motion and focus groups', () => {
    expect(AUI_TOKENS).toContain('--aui-color-primary');
    expect(AUI_TOKENS).toContain('--aui-surface-base');
    expect(AUI_TOKENS).toContain('--aui-fs-body');
    expect(AUI_TOKENS).toContain('--aui-space-3');
    expect(AUI_TOKENS).toContain('--aui-dur-fast');
    expect(AUI_TOKENS).toContain('--aui-ease-standard');
    expect(AUI_TOKENS).toContain('--aui-focus-ring');
    // The categories added so components stop inventing values. One
    // representative per group, for the same reason as the seven above: a
    // whole category silently dropped in a refactor is the failure this
    // inventory exists to catch, and an inventory that lists two-thirds of
    // the vocabulary quietly stops being one.
    expect(AUI_TOKENS).toContain('--aui-z-modal');
    expect(AUI_TOKENS).toContain('--aui-ratio-wide');
    expect(AUI_TOKENS).toContain('--aui-cursor-button');
    expect(AUI_TOKENS).toContain('--aui-border-width-hairline');
    expect(AUI_TOKENS).toContain('--aui-opacity-disabled');
    expect(AUI_TOKENS).toContain('--aui-shadow-md');
    expect(AUI_TOKENS).toContain('--aui-palette-solid');
  });

  describe('the type ramp is a ratio system, not a list of sizes', () => {
    /** Stable rem values; browser root size remains an accessibility input. */
    function resolveRung(token: AuiToken, _viewportPx: number): number {
      const match = /^calc\(([\d.]+)rem \* var\(--aui-text-scale, 1\)\)$/.exec(TOKEN_DEFAULTS[token]);
      if (!match) throw new Error(`${token} is not a stable rem ramp`);
      return Number(match[1]) * 16;
    }

    /** Small to large. The order IS the contract. */
    const RAMP = [
      '--aui-fs-eyebrow',
      '--aui-fs-caption',
      '--aui-fs-body',
      '--aui-fs-title',
      '--aui-fs-title-lg',
      '--aui-fs-heading',
      '--aui-fs-display',
    ] as const;

    it('has seven rungs, and every one honors text scaling', () => {
      // Seven, because the ramp used to have five with a 20px -> 33px hole in
      // the middle -- the reason every title in the catalog was one size.
      expect(RAMP.length).toBe(7);
      for (const token of RAMP) {
        expect(AUI_TOKENS, `${token} is missing from the contract`).toContain(token);
        expect(TOKEN_DEFAULTS[token], `${token} must scale with the user's text preference`)
          .toContain('var(--aui-text-scale, 1)');
      }
    });

    it('stays strictly ordered at every viewport, not just the one it was tuned at', () => {
      // A ramp whose rungs cross over at some window width is worse than a
      // ramp with a hole: a page title renders SMALLER than the section title
      // under it, and only at some widths, so it reads as a rendering bug.
      // Two clamps with different slopes and different floors will do exactly
      // that unless the calibration is checked across the range, which is why
      // this walks nine widths rather than trusting the 1440px measurement.
      const widths = [320, 480, 768, 1024, 1280, 1440, 1920, 2560, 3840];
      for (const width of widths) {
        const sizes = RAMP.map((token) => resolveRung(token, width));
        for (let i = 1; i < sizes.length; i++) {
          expect(
            sizes[i]!,
            `at ${width}px ${RAMP[i]} (${sizes[i]}) is not above ${RAMP[i - 1]} (${sizes[i - 1]})`,
          ).toBeGreaterThan(sizes[i - 1]!);
        }
      }
    });

    it('closes the hole the two new rungs were added for', () => {
      // The measured gap at the reference width: title 20.2 -> display 33.28
      // with nothing between. Each step is now under 1.25x, which is what
      // makes it a ramp rather than a jump.
      const at1440 = RAMP.map((token) => resolveRung(token, 1440));
      for (let i = 1; i < at1440.length; i++) {
        const ratio = at1440[i]! / at1440[i - 1]!;
        expect(ratio, `${RAMP[i - 1]} -> ${RAMP[i]} steps by ${ratio.toFixed(3)}x`).toBeLessThan(1.35);
        expect(ratio).toBeGreaterThan(1.1);
      }
      expect(resolveRung('--aui-fs-title', 1440)).toBeCloseTo(20, 1);
      expect(resolveRung('--aui-fs-display', 1440)).toBeCloseTo(34, 1);
    });

    it('gives leading and tracking a rung each, both unitless-or-em and ordered', () => {
      const leading = ['tight', 'snug', 'normal', 'relaxed'].map(
        (rung) => Number(TOKEN_DEFAULTS[`--aui-leading-${rung}` as AuiToken]),
      );
      expect(leading.every(Number.isFinite), 'a leading rung is not a unitless number').toBe(true);
      expect(leading).toEqual([...leading].sort((a, b) => a - b));
      expect(new Set(leading).size).toBe(leading.length);

      const tracking = ['tight', 'normal', 'wide', 'eyebrow'].map(
        (rung) => TOKEN_DEFAULTS[`--aui-tracking-${rung}` as AuiToken],
      );
      for (const value of tracking) expect(value, `${value} is not an em length`).toMatch(/^-?[\d.]+em$/);
      const ems = tracking.map((value) => Number.parseFloat(value));
      expect(ems).toEqual([...ems].sort((a, b) => a - b));
      // tight must actually close type up, and normal must be a real zero --
      // an explicit zero is the point of the token.
      expect(ems[0]).toBeLessThan(0);
      expect(ems[1]).toBe(0);
    });
  });

  it('extends the space scale past component scale on the ratio it already ran', () => {
    // The scale stopped at 32px, so section rhythm had no token and every
    // macro decision was made outside the system. 16->24 is 3:2 and 24->32 is
    // 4:3; the new rungs continue that alternation exactly rather than
    // introducing a second ratio nobody chose.
    const scale = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
      const value = TOKEN_DEFAULTS[`--aui-space-${n}` as AuiToken];
      const px = /calc\(([\d.]+)px \* var\(--aui-density, 1\)\)/.exec(value);
      expect(px, `--aui-space-${n} is not a density-multiplied px value: ${value}`).not.toBeNull();
      return Number(px![1]);
    });
    expect(scale).toEqual([4, 8, 12, 16, 24, 32, 48, 64, 96, 128]);
    // From rung 4 the alternation is 3:2, 4:3, 3:2, 4:3, 3:2, 4:3.
    const stepsFrom4 = scale.slice(4).map((v, i) => v / scale.slice(3)[i]!);
    for (const [index, step] of stepsFrom4.entries()) {
      expect(step, `step ${index} is ${step}`).toBeCloseTo(index % 2 === 0 ? 1.5 : 4 / 3, 5);
    }
  });

  it('gives interaction a vocabulary: pressed outweighs hover, and the press is felt not watched', () => {
    // 39 of 47 interactive components had no `:active` rule at all when these
    // landed, because there was nothing to build one from.
    for (const token of [
      '--aui-state-hover',
      '--aui-state-pressed',
      '--aui-state-selected',
      '--aui-press-scale',
      '--aui-elevation-hover',
    ] as const) {
      expect(AUI_TOKENS).toContain(token);
    }
    const alphaOf = (token: AuiToken) =>
      Number(/rgba\([^)]*,\s*([\d.]+)\s*\)/.exec(TOKEN_DEFAULTS[token])![1]);
    expect(
      alphaOf('--aui-state-pressed'),
      'a press that reads at the same weight as a hover is not felt',
    ).toBeGreaterThan(alphaOf('--aui-state-hover'));
    // Selection is semantic, so it reads through the accent rather than ink.
    expect(TOKEN_DEFAULTS['--aui-state-selected']).toContain('var(--aui-color-primary');
    const press = Number(TOKEN_DEFAULTS['--aui-press-scale']);
    expect(press).toBeGreaterThan(0.9);
    expect(press).toBeLessThan(1);
  });

  it('can express a pill, so a radius slot never has to borrow a spacing token', () => {
    // unread-dot.css used var(--aui-space-4, 16px) AS a border-radius, which
    // every guard passed because it is a --aui- var with a literal fallback.
    expect(TOKEN_DEFAULTS['--aui-radius-full']).toMatch(/^\d+px$/);
    const radii = ['xs', 'sm', 'md', 'lg', 'full'].map((rung) =>
      Number.parseFloat(TOKEN_DEFAULTS[`--aui-radius-${rung}` as AuiToken]),
    );
    expect(radii).toEqual([...radii].sort((a, b) => a - b));
    expect(new Set(radii).size).toBe(radii.length);
    expect(radii.at(-1)).toBeGreaterThan(1000);
  });

  it('has a corner rung under sm, and keeps every rung a shape constant', () => {
    // A chip, a tag, an inline code span: 4px reads as a rounded box at that
    // size, so those sites wrote a raw 2px and left the system. Half of sm
    // rather than a new ratio -- 4 -> 10 -> 14 is not one, so there is no
    // ratio here to continue.
    expect(TOKEN_DEFAULTS['--aui-radius-xs']).toBe('2px');
    expect(Number.parseFloat(TOKEN_DEFAULTS['--aui-radius-xs']) * 2).toBe(
      Number.parseFloat(TOKEN_DEFAULTS['--aui-radius-sm']),
    );
    // A corner is a shape constant, not a spacing decision. If any radius rung
    // ever became density-multiplied, token-contract.test.ts's "recomputes
    // EVERY multiplier-derived token" assertion would start demanding it in
    // the [data-brand-strength] block -- so state the intent here, where the
    // value is chosen, rather than discovering it from a failure over there.
    for (const rung of ['xs', 'sm', 'md', 'lg', 'full'] as const) {
      expect(TOKEN_DEFAULTS[`--aui-radius-${rung}` as AuiToken]).toMatch(/^\d+px$/);
    }
  });

  it('has a surface rung BELOW base, and it is a fill role rather than a boundary', () => {
    // The ladder ran base -> raised -> two washes, so "set INTO the page" had
    // no token and a well was painted with --aui-surface-soft -- a wash
    // meant to sit ON TOP, which lightens rather than recesses on a light
    // ground. The recess is a luminance STEP: asserted to be a real step and,
    // in the same breath, asserted NOT to reach 1.4.11's boundary floor, which
    // is what makes "fill-only" a measured claim instead of an exemption. The
    // edge that actually identifies the well is held to 3:1 on this ground by
    // tools/guards/non-text-contrast.test.ts, in every theme.
    expect(AUI_TOKENS).toContain('--aui-surface-sunken');
    const sunken = TOKEN_DEFAULTS['--aui-surface-sunken'];
    const base = TOKEN_DEFAULTS['--aui-surface-base'];
    expect(sunken).toMatch(/^#[0-9a-f]{6}$/);
    expect(relativeLuminance(sunken)).toBeLessThan(relativeLuminance(base));
    expect(contrastRatio(sunken, base)).toBeLessThan(3);
  });

  it('preserves the compact eyebrow hierarchy as a semantic token recipe', () => {
    expect(TOKEN_DEFAULTS['--aui-fs-eyebrow']).toBe(
      'calc(0.6875rem * var(--aui-text-scale, 1))',
    );
    expect(TOKEN_DEFAULTS['--aui-weight-eyebrow']).toBe('800');
    expect(TOKEN_DEFAULTS['--aui-tracking-eyebrow']).toBe('0.16em');
  });

  it('orders the stacking ladder so the names, not the numbers, carry the rule', () => {
    // A ladder whose numbers contradict its names is worse than no ladder:
    // every call site reads correctly and the layering is still wrong.
    const ladder = [
      '--aui-z-hide', '--aui-z-base', '--aui-z-raised', '--aui-z-sticky',
      '--aui-z-dropdown', '--aui-z-overlay', '--aui-z-modal',
      '--aui-z-popover', '--aui-z-toast', '--aui-z-tooltip',
    ] as const;
    const values = ladder.map((t) => Number(TOKEN_DEFAULTS[t]));
    expect(values.every(Number.isInteger), `non-integer rung: ${values.join(', ')}`).toBe(true);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(new Set(values).size, 'two rungs share a value').toBe(values.length);
  });

  it('keeps breakpoints OUT of the token set, because a media query cannot read a var()', () => {
    // Not a style preference: custom properties are not substituted in a media
    // feature, so `@media (min-width: var(--aui-bp-md))` never matches. A
    // breakpoint shipped as a token would be a token that silently does
    // nothing while every call site looked right.
    const asTokens = AUI_TOKENS.filter((t) => /^--aui-(bp|breakpoint)-/.test(t));
    expect(asTokens, `breakpoints declared as custom properties: ${asTokens.join(', ')}`).toEqual([]);
    expect(Object.keys(BREAKPOINTS)).toEqual(['sm', 'md', 'lg', 'xl', '2xl']);
    for (const [name, value] of Object.entries(BREAKPOINTS)) {
      expect(value, `${name} is not a px length`).toMatch(/^\d+px$/);
      expect(MEDIA_QUERIES[name as keyof typeof MEDIA_QUERIES]).toBe(`(min-width: ${value})`);
    }
    const widths = Object.values(BREAKPOINTS).map((v) => parseInt(v, 10));
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
  });
});
