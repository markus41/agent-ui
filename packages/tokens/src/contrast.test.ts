import { describe, it, expect } from 'vitest';
import {
  relativeLuminance,
  contrastRatio,
  contrastRatioAgainstMix,
  deriveAccentTextColor,
  deriveAccentTextColorForBrandSurfaces,
  deriveOnColor,
  meetsAA,
  meetsNonTextAA,
  compositeOver,
  mixHex,
} from './contrast.js';

describe('contrast', () => {
  it('computes known luminances', () => {
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 5);
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 5);
  });

  it('computes the maximum ratio for black on white', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 2);
  });

  it('is order independent', () => {
    expect(contrastRatio('#3dd6d0', '#04121a')).toBeCloseTo(
      contrastRatio('#04121a', '#3dd6d0'), 5,
    );
  });

  it('accepts shorthand hex', () => {
    expect(contrastRatio('#fff', '#000')).toBeCloseTo(21, 2);
  });

  it('matches the opaque sRGB channel mix used by brand-forward surfaces', () => {
    expect(mixHex('#0d6f6a', '#f7f9fc', 0.12)).toBe('#dbe8ea');
    expect(() => mixHex('#000000', '#ffffff', 1.01)).toThrow(/between 0 and 1/i);
  });

  it('keeps fractional brand-forward channels in the AA derivation', () => {
    const accent = '#44bb22';
    const foreground = deriveAccentTextColorForBrandSurfaces(
      accent,
      ['#f7f9fc', '#ffffff'],
      0.12,
    );
    expect(foreground).not.toBe('#2d7c17');
    expect(contrastRatioAgainstMix(foreground, accent, '#f7f9fc', 0.12)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatioAgainstMix(foreground, accent, '#ffffff', 0.12)).toBeGreaterThanOrEqual(4.5);
  });

  it('derives a readable foreground for a light accent', () => {
    expect(deriveOnColor('#3dd6d0')).toBe('#000000');
  });

  it('derives a readable foreground for a dark accent', () => {
    expect(deriveOnColor('#12203a')).toBe('#ffffff');
  });

  it('always derives a foreground that meets AA', () => {
    const accents = ['#3dd6d0', '#12203a', '#f2b544', '#8b7dff', '#e66c57', '#48c78e', '#808080'];
    for (const accent of accents) {
      expect(meetsAA(accent, deriveOnColor(accent)), `${accent} fails AA`).toBe(true);
    }
  });

  it('derives a near-white accent into readable text on every light surface', () => {
    const surfaces = ['#f7f9fc', '#ffffff'];
    const text = deriveAccentTextColor('#fefefe', surfaces);
    expect(text).not.toBe('#fefefe');
    for (const surface of surfaces) {
      expect(meetsAA(text, surface), `${text} fails on ${surface}`).toBe(true);
    }
  });

  it('preserves a near-white accent when every target surface is dark', () => {
    const surfaces = ['#060b14', '#0b1521', '#000000', '#070d16'];
    const text = deriveAccentTextColor('#fefefe', surfaces);
    expect(text).toBe('#fefefe');
    for (const surface of surfaces) {
      expect(meetsAA(text, surface), `${text} fails on ${surface}`).toBe(true);
    }
  });

  it('rejects an empty surface list instead of publishing an unscoped text colour', () => {
    expect(() => deriveAccentTextColor('#fefefe', [])).toThrow(/at least one surface/i);
  });

  it('rejects malformed input rather than returning a wrong number', () => {
    expect(() => relativeLuminance('not-a-colour')).toThrow(/hex colour/i);
  });

  describe('non-text contrast (WCAG 1.4.11)', () => {
    it('holds 3:1, not the 4.5:1 body-text floor', () => {
      // The pair that separates the two thresholds: a boundary a person can
      // see, that a body-text rule would reject. Asserting both directions on
      // ONE colour is what proves this is a different threshold rather than an
      // alias of meetsAA -- a `return meetsAA(a, b)` typo passes any test that
      // only ever checks colours far from the boundary.
      const boundary = '#8e8267';
      const parchment = '#faf6ef';
      expect(contrastRatio(boundary, parchment)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(boundary, parchment)).toBeLessThan(4.5);
      expect(meetsNonTextAA(boundary, parchment)).toBe(true);
      expect(meetsAA(boundary, parchment)).toBe(false);
    });

    it('rejects the boundary this package shipped before the uplift', () => {
      // #d8cfbc was --aui-line-subtle in the light theme and measured 1.44:1
      // on --aui-surface-base. It survives as --aui-line-hairline, the
      // DECORATIVE rung, which 1.4.11 exempts -- so this is the value the new
      // threshold must still call a failure when it is asked to identify a
      // control.
      expect(meetsNonTextAA('#d8cfbc', '#faf6ef')).toBe(false);
      expect(contrastRatio('#d8cfbc', '#faf6ef')).toBeLessThan(3);
    });

    it('is exactly inclusive at 3:1', () => {
      // #949494 on #ffffff is 3.03:1 and #969696 is 2.97:1 -- the tightest
      // representable pair either side of the floor on the 8-bit grid, so a
      // `> 3` typo for `>= 3` cannot hide behind slack.
      expect(contrastRatio('#949494', '#ffffff')).toBeGreaterThanOrEqual(3);
      expect(meetsNonTextAA('#949494', '#ffffff')).toBe(true);
      expect(meetsNonTextAA('#969696', '#ffffff')).toBe(false);
    });

    it('composites a translucent boundary against the ground it is painted on', () => {
      // A translucent border has no ratio of its own. --aui-line-strong is
      // rgba(29, 42, 58, 0.62) in the light theme: the literal is near-black
      // (13.49:1 raw against parchment) and the RENDERED line is 4.15:1. Reading
      // the literal is how a boundary passes a check it does not meet.
      const raw = contrastRatio('#1d2a3a', '#faf6ef');
      const rendered = contrastRatio(compositeOver('#1d2a3a', '#faf6ef', 0.62), '#faf6ef');
      expect(raw).toBeGreaterThan(10);
      expect(rendered).toBeLessThan(5);
      expect(meetsNonTextAA(compositeOver('#1d2a3a', '#faf6ef', 0.62), '#faf6ef')).toBe(true);
      // The same paint at the pre-uplift 0.28 is the failure this replaced.
      expect(meetsNonTextAA(compositeOver('#1d2a3a', '#faf6ef', 0.28), '#faf6ef')).toBe(false);
    });

    it('composites identically to the color-mix model the palette ladder uses', () => {
      // Alpha over an opaque backdrop and `color-mix(in srgb, X w%, backdrop)`
      // are the same arithmetic. Stating it here means the guard that measures
      // --aui-palette-border can use one function for both spellings instead
      // of a second blending model that could disagree.
      expect(compositeOver('#a84516', '#faf6ef', 0.75)).toBe(mixHex('#a84516', '#faf6ef', 0.75));
      expect(() => compositeOver('#000000', '#ffffff', 1.5)).toThrow(/between 0 and 1/i);
    });
  });
});
