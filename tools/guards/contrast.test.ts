import { describe, it, expect } from 'vitest';
import {
  toTokenOverrides, resolvePreferences, meetsAA, TOKEN_DEFAULTS,
  type UserPreferences,
} from '@ahling_dev/agent-ui-tokens';

/** A spread of accents across hue and lightness, including hostile mid-greys. */
const ACCENTS = [
  '#3dd6d0', '#f2b544', '#8b7dff', '#e66c57', '#48c78e',
  '#ffffff', '#000000', '#808080', '#7f7f7f', '#787878', '#12203a', '#fefefe',
];
const DENSITIES: NonNullable<UserPreferences['density']>[] = ['compact', 'comfortable', 'spacious'];
const SCALES = [0.5, 1, 1.6, 5];

describe('contrast under personalization', () => {
  it('every reachable accent yields a readable on-primary', () => {
    const failures: string[] = [];
    for (const accent of ACCENTS) {
      const o = toTokenOverrides({ accent });
      const fg = o['--aui-color-on-primary']!;
      if (!meetsAA(accent, fg)) failures.push(`${accent} on ${fg}`);
    }
    expect(failures, `unreadable pairings: ${failures.join(', ')}`).toEqual([]);
  });

  it('every axis combination produces well-formed token values', () => {
    for (const accent of ACCENTS) {
      for (const density of DENSITIES) {
        for (const textScale of SCALES) {
          const prefs = resolvePreferences(
            { accent, density, textScale, motion: 'reduced' },
            { locked: [] },
          );
          const o = toTokenOverrides(prefs);
          expect(Number(o['--aui-density'])).toBeGreaterThan(0);
          expect(Number(o['--aui-text-scale'])).toBeGreaterThanOrEqual(0.85);
          expect(Number(o['--aui-text-scale'])).toBeLessThanOrEqual(1.6);
        }
      }
    }
  });

  it('a locked axis cannot be overridden', () => {
    const o = toTokenOverrides(
      resolvePreferences({ accent: '#ff0000' }, { locked: ['accent'] }),
    );
    expect(o['--aui-color-primary']).toBeUndefined();
  });

  it('the shipped defaults are themselves readable', () => {
    expect(
      meetsAA(TOKEN_DEFAULTS['--aui-color-primary'], TOKEN_DEFAULTS['--aui-color-on-primary']),
    ).toBe(true);
    expect(
      meetsAA(TOKEN_DEFAULTS['--aui-surface-base'], TOKEN_DEFAULTS['--aui-text']),
    ).toBe(true);
  });

  it('every status text token is readable on the strongest dark badge ground', () => {
    // The badge paints --aui-surface-strong (10% white) over the raised
    // #0b1521 surface, which Chromium composites to #232c37. Testing the
    // composite catches status colours that are valid on the base surface but
    // slip below AA inside the actual badge treatment.
    const badgeGround = '#232c37';
    const statusTokens = [
      '--aui-color-success',
      '--aui-color-danger',
      '--aui-color-warning',
      '--aui-color-info',
    ] as const;
    const failures = statusTokens.filter((token) => !meetsAA(TOKEN_DEFAULTS[token], badgeGround));

    expect(failures, `status tokens below AA on ${badgeGround}: ${failures.join(', ')}`).toEqual([]);
  });
});
