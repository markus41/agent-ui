import { contrastRatio, meetsAA, toTokenOverrides, type UserPreferences } from '@ahling_dev/agent-ui-tokens';
import { readString, type JsonObject, type ToolDefinition, type ToolOutcome } from './types.js';
import type { CatalogSource } from './source.js';

/**
 * `theme_overrides` (`toTokenOverrides` from `@ahling_dev/agent-ui-tokens`,
 * already a static dependency of this package) and `contrast_check` (the same
 * package's WCAG helpers). `get_tokens` stays in `tools.ts` — it reads the
 * static token contract, not a live derivation, so it never moved here.
 */

const STYLE_AXES = ['theme', 'accent', 'density', 'textScale', 'motion', 'fontFamily', 'radius', 'colorblind'] as const;
const FONT_FAMILY_VALUES = ['system', 'humanist', 'geometric', 'serif', 'mono'] as const;
const RADIUS_VALUES = ['none', 'small', 'default', 'large', 'pill'] as const;

export const THEMING_TOOLS: readonly ToolDefinition[] = [
  {
    name: 'theme_overrides',
    title: 'Derive token overrides from user preferences',
    description:
      'Run one UserPreferences object through toTokenOverrides: the exact --aui-* custom properties a personalization axis (accent, density, textScale, motion, fontFamily, radius) derives, plus a ready-to-paste CSS block. No preference can produce an unreadable surface — accent text and the focus ring are derived for contrast, never taken verbatim.',
    inputSchema: {
      type: 'object',
      properties: {
        theme: { type: 'string', enum: ['light', 'dark', 'truedark', 'system'] },
        accent: { type: 'string', description: 'A hex colour, e.g. "#3dd6d0".' },
        density: { type: 'string', enum: ['compact', 'comfortable', 'spacious'] },
        textScale: { type: 'number', minimum: 0.85, maximum: 1.6 },
        motion: { type: 'string', enum: ['full', 'reduced', 'none'] },
        fontFamily: { type: 'string', enum: [...FONT_FAMILY_VALUES] },
        radius: { type: 'string', enum: [...RADIUS_VALUES] },
      },
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        overrides: { type: 'object' },
        css: { type: 'string' },
        selector: { type: 'string' },
      },
      required: ['overrides', 'css'],
    },
  },
  {
    name: 'contrast_check',
    title: 'Check a foreground/background contrast ratio',
    description:
      'WCAG 2.1 contrast ratio between two hex colours, with the AA and AAA verdicts for normal and large text.',
    inputSchema: {
      type: 'object',
      properties: {
        foreground: { type: 'string', description: 'A hex colour, e.g. "#111111".' },
        background: { type: 'string', description: 'A hex colour, e.g. "#ffffff".' },
      },
      required: ['foreground', 'background'],
      additionalProperties: false,
    },
    outputSchema: {
      type: 'object',
      properties: {
        ratio: { type: 'number' },
        aaNormalText: { type: 'boolean' },
        aaLargeText: { type: 'boolean' },
        aaaNormalText: { type: 'boolean' },
        aaaLargeText: { type: 'boolean' },
      },
      required: ['ratio', 'aaNormalText', 'aaLargeText', 'aaaNormalText', 'aaaLargeText'],
    },
  },
];

function readPreferences(args: JsonObject): UserPreferences | ToolOutcome {
  const prefs: UserPreferences = {};
  const theme = args['theme'];
  if (theme !== undefined) {
    if (typeof theme !== 'string' || !['light', 'dark', 'truedark', 'system'].includes(theme)) {
      return { ok: false, invalidParams: true, message: '"theme" must be one of light, dark, truedark, system.' };
    }
    prefs.theme = theme as 'light' | 'dark' | 'truedark' | 'system';
  }
  const accent = readString(args, 'accent');
  if (accent) prefs.accent = accent;
  const density = args['density'];
  if (density !== undefined) {
    if (typeof density !== 'string' || !['compact', 'comfortable', 'spacious'].includes(density)) {
      return { ok: false, invalidParams: true, message: '"density" must be one of compact, comfortable, spacious.' };
    }
    prefs.density = density as 'compact' | 'comfortable' | 'spacious';
  }
  const textScale = args['textScale'];
  if (textScale !== undefined) {
    if (typeof textScale !== 'number' || !Number.isFinite(textScale)) {
      return { ok: false, invalidParams: true, message: '"textScale" must be a number.' };
    }
    prefs.textScale = textScale;
  }
  const motion = args['motion'];
  if (motion !== undefined) {
    if (typeof motion !== 'string' || !['full', 'reduced', 'none'].includes(motion)) {
      return { ok: false, invalidParams: true, message: '"motion" must be one of full, reduced, none.' };
    }
    prefs.motion = motion as 'full' | 'reduced' | 'none';
  }
  const fontFamily = args['fontFamily'];
  if (fontFamily !== undefined) {
    if (typeof fontFamily !== 'string' || !FONT_FAMILY_VALUES.includes(fontFamily as (typeof FONT_FAMILY_VALUES)[number])) {
      return { ok: false, invalidParams: true, message: `"fontFamily" must be one of ${FONT_FAMILY_VALUES.join(', ')}.` };
    }
    prefs.fontFamily = fontFamily as (typeof FONT_FAMILY_VALUES)[number];
  }
  const radius = args['radius'];
  if (radius !== undefined) {
    if (typeof radius !== 'string' || !RADIUS_VALUES.includes(radius as (typeof RADIUS_VALUES)[number])) {
      return { ok: false, invalidParams: true, message: `"radius" must be one of ${RADIUS_VALUES.join(', ')}.` };
    }
    prefs.radius = radius as (typeof RADIUS_VALUES)[number];
  }
  return prefs;
}

function isOutcome(value: UserPreferences | ToolOutcome): value is ToolOutcome {
  return 'ok' in value;
}

function themeOverrides(_source: CatalogSource, args: JsonObject): ToolOutcome {
  const prefs = readPreferences(args);
  if (isOutcome(prefs)) return prefs;
  if (Object.keys(prefs).length === 0) {
    return {
      ok: false,
      invalidParams: true,
      message: `Pass at least one preference axis: ${STYLE_AXES.join(', ')}.`,
    };
  }
  let overrides: Partial<Record<string, string>>;
  try {
    overrides = toTokenOverrides(prefs);
  } catch (error) {
    return {
      ok: false,
      invalidParams: true,
      message: error instanceof Error ? error.message : String(error),
    };
  }
  const entries = Object.entries(overrides);
  const css =
    entries.length === 0
      ? '/* No token overrides for the given preferences. */'
      : [':root {', ...entries.map(([token, value]) => `  ${token}: ${value};`), '}'].join('\n');
  return {
    ok: true,
    payload: { overrides, css, selector: ':root' },
  };
}

function contrastCheck(_source: CatalogSource, args: JsonObject): ToolOutcome {
  const foreground = readString(args, 'foreground');
  const background = readString(args, 'background');
  if (!foreground || !background) {
    return { ok: false, invalidParams: true, message: '"foreground" and "background" hex colours are both required.' };
  }
  let ratio: number;
  try {
    ratio = contrastRatio(foreground, background);
  } catch (error) {
    return { ok: false, invalidParams: true, message: error instanceof Error ? error.message : String(error) };
  }
  return {
    ok: true,
    payload: {
      foreground,
      background,
      ratio: Math.round(ratio * 100) / 100,
      // WCAG 2.1: AA is 4.5:1 normal text / 3:1 large text (18pt, or 14pt
      // bold); AAA is 7:1 normal text / 4.5:1 large text.
      aaNormalText: meetsAA(foreground, background),
      aaLargeText: ratio >= 3,
      aaaNormalText: ratio >= 7,
      aaaLargeText: ratio >= 4.5,
    },
  };
}

export const THEMING_HANDLERS: Readonly<Record<string, (source: CatalogSource, args: JsonObject) => ToolOutcome>> = {
  theme_overrides: themeOverrides,
  contrast_check: contrastCheck,
};
