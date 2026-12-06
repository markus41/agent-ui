import { describe, it, expect } from 'vitest';
import {
  STYLE_AXES, resolvePreferences, toTokenOverrides,
} from './personalization.js';
import { contrastRatioAgainstMix, meetsAA, mixHex } from './contrast.js';

describe('personalization', () => {
  it('declares the style axes', () => {
    expect(STYLE_AXES).toEqual([
      'theme', 'accent', 'density', 'textScale', 'motion', 'fontFamily', 'radius', 'colorblind',
    ]);
  });

  it('drops axes the tenant has locked', () => {
    const resolved = resolvePreferences(
      { accent: '#ff0000', density: 'compact' },
      { locked: ['accent'] },
    );
    expect(resolved.accent).toBeUndefined();
    expect(resolved.density).toBe('compact');
  });

  it('keeps everything when nothing is locked', () => {
    const resolved = resolvePreferences({ accent: '#ff0000' }, { locked: [] });
    expect(resolved.accent).toBe('#ff0000');
  });

  it('maps density to the density multiplier', () => {
    expect(toTokenOverrides({ density: 'compact' })['--aui-density']).toBe('0.85');
    expect(toTokenOverrides({ density: 'comfortable' })['--aui-density']).toBe('1');
    expect(toTokenOverrides({ density: 'spacious' })['--aui-density']).toBe('1.2');
  });

  it('clamps text scale into a legible range', () => {
    expect(toTokenOverrides({ textScale: 5 })['--aui-text-scale']).toBe('1.6');
    expect(toTokenOverrides({ textScale: 0 })['--aui-text-scale']).toBe('0.85');
  });

  it('zeroes durations when motion is none', () => {
    const overrides = toTokenOverrides({ motion: 'none' });
    expect(overrides['--aui-dur-base']).toBe('0ms');
    expect(overrides['--aui-dur-fast']).toBe('0ms');
  });

  it('shortens (but does not zero) base/slow durations when motion is reduced, leaving instant/fast alone', () => {
    const overrides = toTokenOverrides({ motion: 'reduced' });
    expect(overrides['--aui-dur-base']).toBe('80ms');
    expect(overrides['--aui-dur-slow']).toBe('120ms');
    expect(overrides['--aui-dur-instant']).toBeUndefined();
    expect(overrides['--aui-dur-fast']).toBeUndefined();
  });

  it('derives an on-primary colour for any chosen accent', () => {
    const overrides = toTokenOverrides({ accent: '#f2b544' });
    expect(overrides['--aui-color-primary']).toBe('#f2b544');
    expect(meetsAA('#f2b544', overrides['--aui-color-on-primary']!)).toBe(true);
  });

  it('derives a theme-aware accent-as-text token for a near-white accent', () => {
    const accent = '#fefefe';
    const textToken = toTokenOverrides({ accent })['--aui-color-primary-text'];
    expect(textToken).toMatch(/^light-dark\(#[0-9a-f]{6}, #[0-9a-f]{6}\)$/i);
    const [, lightText, darkText] = textToken!.match(/^light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)$/i)!;
    // The grounds root.css actually paints, listed here rather than imported
    // so a silent narrowing of LIGHT_SURFACES/DARK_SURFACES cannot narrow this
    // assertion with it. Light is [data-theme='light']; dark is the union of
    // the base rule, [data-theme='dark'] and [data-theme='truedark'].
    expect(meetsAA(lightText!, '#faf6ef')).toBe(true);
    expect(meetsAA(lightText!, '#ffffff')).toBe(true);
    expect(meetsAA(darkText!, '#060b14')).toBe(true);
    expect(meetsAA(darkText!, '#0b1521')).toBe(true);
    expect(meetsAA(darkText!, '#14181f')).toBe(true);
    expect(meetsAA(darkText!, '#1a202a')).toBe(true);
    expect(meetsAA(darkText!, '#000000')).toBe(true);
    expect(meetsAA(darkText!, '#141414')).toBe(true);
    for (const surface of ['#faf6ef', '#ffffff']) {
      expect(meetsAA(lightText!, mixHex(accent, surface, 0.12))).toBe(true);
    }
    for (const surface of ['#060b14', '#0b1521', '#14181f', '#1a202a', '#000000', '#141414']) {
      expect(meetsAA(darkText!, mixHex(accent, surface, 0.12))).toBe(true);
    }
  });

  it('derives the focus ring from the same safe theme-aware colour pair', () => {
    const overrides = toTokenOverrides({ accent: '#fefefe' });
    expect(overrides['--aui-focus-ring']).toBe(overrides['--aui-color-primary-text']);
  });

  it('keeps #44bb22 readable on the fractional light brand-forward ground', () => {
    const accent = '#44bb22';
    const textToken = toTokenOverrides({ accent })['--aui-color-primary-text']!;
    const lightText = textToken.match(/^light-dark\((#[0-9a-f]{6}),/i)?.[1];
    expect(lightText).toBeTruthy();
    expect(contrastRatioAgainstMix(lightText!, accent, '#faf6ef', 0.12)).toBeGreaterThanOrEqual(4.5);
  });

  it('rejects a malformed accent rather than emitting a broken token', () => {
    expect(() => toTokenOverrides({ accent: 'chartreuse-ish' })).toThrow(/hex colour/i);
  });

  it.each([
    ['system', '"Public Sans", "Segoe UI", ui-sans-serif, system-ui, -apple-system, sans-serif'],
    ['humanist', '"Seravek", "Gill Sans Nova", Ubuntu, Calibri, "DejaVu Sans", "Source Sans Pro", sans-serif'],
    ['geometric', '"Century Gothic", "Avenir Next", Poppins, "URW Gothic", Futura, sans-serif'],
    ['serif', '"Iowan Old Style", "Palatino Linotype", "URW Palladio L", Georgia, serif'],
    ['mono', '"Cascadia Mono", Consolas, ui-monospace, SFMono-Regular, Menlo, monospace'],
  ] as const)('maps fontFamily "%s" onto sans and display together', (value, stack) => {
    const overrides = toTokenOverrides({ fontFamily: value });
    expect(overrides['--aui-font-sans']).toBe(stack);
    expect(overrides['--aui-font-display']).toBe(stack);
    expect(overrides['--aui-font-sans']).toBe(overrides['--aui-font-display']);
    // Every named stack ends in a generic family, and never fetches a remote face.
    expect(stack).not.toMatch(/url\(/i);
  });

  it('rejects an unknown font family value rather than emitting a broken token', () => {
    expect(() =>
      toTokenOverrides({ fontFamily: 'Arial, sans-serif' as unknown as never }),
    ).toThrow(/font family/i);
  });

  it.each([
    ['none', { sm: '0px', md: '0px', lg: '0px' }],
    ['small', { sm: '2px', md: '4px', lg: '8px' }],
    ['large', { sm: '8px', md: '14px', lg: '22px' }],
    ['pill', { sm: '999px', md: '999px', lg: '999px' }],
  ] as const)('scales the radius rungs for "%s"', (value, rungs) => {
    const overrides = toTokenOverrides({ radius: value });
    expect(overrides['--aui-radius-sm']).toBe(rungs.sm);
    expect(overrides['--aui-radius-md']).toBe(rungs.md);
    expect(overrides['--aui-radius-lg']).toBe(rungs.lg);
  });

  it('omits radius tokens for "default", matching no radius preference at all', () => {
    const withDefault = toTokenOverrides({ radius: 'default' });
    const withNone = toTokenOverrides({});
    expect(withDefault['--aui-radius-sm']).toBeUndefined();
    expect(withDefault['--aui-radius-md']).toBeUndefined();
    expect(withDefault['--aui-radius-lg']).toBeUndefined();
    expect(withDefault).toEqual(withNone);
  });

  it('rejects an unrecognized radius value rather than emitting a broken token', () => {
    expect(() =>
      toTokenOverrides({ radius: 'huge' as unknown as never }),
    ).toThrow(/radius/i);
  });

  it('drops a locked radius axis', () => {
    const resolved = resolvePreferences(
      { radius: 'pill', density: 'compact' },
      { locked: ['radius'] },
    );
    expect(resolved.radius).toBeUndefined();
    expect(resolved.density).toBe('compact');
  });

  it('drops a locked fontFamily axis', () => {
    const resolved = resolvePreferences(
      { fontFamily: 'serif', density: 'compact' },
      { locked: ['fontFamily'] },
    );
    expect(resolved.fontFamily).toBeUndefined();
    expect(resolved.density).toBe('compact');
  });
});
