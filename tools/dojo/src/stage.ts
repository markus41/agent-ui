/**
 * The shared stage: one set of presentation settings every tab inherits.
 *
 * `docs-site/client/runtime.ts` already has a stage deck, per example. Audit C
 * item 4 asks for the same axes promoted to a persistent top-level bar so all
 * three protocol tabs inherit them, plus locale and RTL, which are "currently
 * absent anywhere in `runtime.js`". This module is that model. It deliberately
 * keeps the docs site's vocabulary — `data-theme`, `data-palette`, the
 * `toTokenOverrides` personalization axes — so the two surfaces read as one
 * system even though they are separate builds.
 *
 * ### Applied as ATTRIBUTES on the stage element, never a stored global
 *
 * Audit C item 8: the docs site's single unscoped `localStorage['aui-docs-theme']`
 * key is right for one visitor's one preference and wrong for anything holding
 * several simultaneous states — the audit watched it change between tab loads
 * under a shared browser profile. The dojo shows several live surfaces at once
 * and has to be able to give two of them different stages, so every axis here
 * is written onto a stage ELEMENT (the pattern "Compare themes" already uses
 * correctly). Nothing in this module touches `localStorage`. A stage travels in
 * the URL instead — see `share.ts` — which is per-link rather than per-browser.
 *
 * ### RTL is a direction, not a text alignment
 *
 * `dir` is set from the library's own `directionForLocale`, and the locale is
 * published through `setLocaleContext` so the components' dates, numbers and
 * messages resolve in that locale too. Setting `dir` without the locale context
 * would be the "class that flips text-align" this was explicitly not to be.
 */
import { directionForLocale, setLocaleContext, type TextDirection } from '@ahling_dev/agent-ui-core';
import { toTokenOverrides, type UserPreferences } from '@ahling_dev/agent-ui-tokens';

export const STAGE_THEMES = ['system', 'light', 'dark', 'truedark'] as const;
export type StageTheme = (typeof STAGE_THEMES)[number];

export const STAGE_DENSITIES = ['compact', 'comfortable', 'spacious'] as const;
export type StageDensity = (typeof STAGE_DENSITIES)[number];

export const STAGE_MOTIONS = ['full', 'reduced', 'none'] as const;
export type StageMotion = (typeof STAGE_MOTIONS)[number];

export const STAGE_CONTRASTS = ['normal', 'more'] as const;
export type StageContrast = (typeof STAGE_CONTRASTS)[number];

/** The palette overlays `packages/tokens/src/root.css` declares, plus "none". */
export const STAGE_PALETTES = ['', 'primary', 'success', 'warning', 'danger', 'info'] as const;
export type StagePalette = (typeof STAGE_PALETTES)[number];

/**
 * The locales the bar offers.
 *
 * Three LTR and two RTL, so `dir=rtl` is one click away rather than a typed
 * tag, and so a date and a number visibly change with the locale rather than
 * only the direction. `directionForLocale` decides the direction; this list
 * never hard-codes it.
 */
export const STAGE_LOCALES = ['en-US', 'de-DE', 'ja-JP', 'ar-EG', 'he-IL'] as const;
export type StageLocale = (typeof STAGE_LOCALES)[number];

export const STAGE_TEXT_SCALES = [0.85, 1, 1.15, 1.3, 1.6] as const;

export type StageSettings = {
  readonly theme: StageTheme;
  readonly density: StageDensity;
  readonly textScale: number;
  readonly motion: StageMotion;
  readonly contrast: StageContrast;
  readonly locale: StageLocale;
  readonly palette: StagePalette;
};

export const DEFAULT_STAGE: StageSettings = Object.freeze({
  theme: 'system',
  density: 'comfortable',
  textScale: 1,
  motion: 'full',
  contrast: 'normal',
  locale: 'en-US',
  palette: '',
});

/** The direction this stage renders in. Derived, never stored beside the locale. */
export function stageDirection(settings: StageSettings): TextDirection {
  return directionForLocale(settings.locale);
}

/** The personalization preferences this stage maps onto, for `toTokenOverrides`. */
export function stagePreferences(settings: StageSettings): UserPreferences {
  return {
    density: settings.density,
    ...(settings.textScale === 1 ? {} : { textScale: settings.textScale }),
    ...(settings.motion === 'full' ? {} : { motion: settings.motion }),
  };
}

/**
 * Token overrides for one stage, including the contrast axis.
 *
 * `prefers-contrast: more` is a wave-3 item (U-019) and there is no ratified
 * high-contrast token tier yet, so `more` is expressed here the only honest way
 * available today: by re-pointing two subtle tokens at their already-declared
 * strong siblings. Every value is a token reference carrying the shipped
 * literal as its fallback — no raw colour is written, and nothing here invents
 * a value the design system has not already ratified. The UI says as much.
 */
export function stageTokenOverrides(settings: StageSettings): Readonly<Record<string, string>> {
  let overrides: Record<string, string>;
  try {
    overrides = { ...toTokenOverrides(stagePreferences(settings)) };
  } catch {
    // A preference the library refuses is a preference this page does not
    // apply. It never becomes a broken stage.
    overrides = {};
  }
  if (settings.contrast === 'more') {
    overrides['--aui-line-subtle'] = 'var(--aui-line-strong, rgba(255, 255, 255, 0.18))';
    overrides['--aui-text-muted'] = 'var(--aui-text-soft, #b9c5d2)';
    overrides['--aui-text-soft'] = 'var(--aui-text, #f7f9fc)';
  }
  return overrides;
}

/**
 * Resolves `system` to what the browser currently asks for.
 *
 * `root.css` resolves `[data-theme='system']` on its own, so this exists only
 * so the bar can show which of light/dark `system` currently means. Absent
 * `matchMedia` — a non-browser render, or a very old engine — the untagged
 * default is dark, so that is what is reported.
 */
export function resolveStageTheme(theme: StageTheme, matcher?: (query: string) => boolean): Exclude<StageTheme, 'system'> {
  if (theme !== 'system') return theme;
  const matches = matcher ?? ((query: string) => globalThis.matchMedia?.(query).matches === true);
  return matches('(prefers-color-scheme: light)') ? 'light' : 'dark';
}

/**
 * Writes a stage onto one element.
 *
 * Every axis lands on THIS element, so two stages can hold different settings
 * on the same page. Returns nothing: the element is the state.
 */
export function applyStage(element: HTMLElement, settings: StageSettings): void {
  element.setAttribute('data-theme', settings.theme);
  element.setAttribute('data-contrast', settings.contrast);
  if (settings.palette === '') element.removeAttribute('data-palette');
  else element.setAttribute('data-palette', settings.palette);

  element.lang = settings.locale;
  element.dir = stageDirection(settings);

  setLocaleContext(element, { locale: settings.locale });

  for (const name of declaredTokenNames(element.style)) element.style.removeProperty(name);
  for (const [token, value] of Object.entries(stageTokenOverrides(settings))) {
    element.style.setProperty(token, value);
  }
}

/**
 * Every `--aui-*` custom property currently declared inline.
 *
 * Read by index through `length`/`item`, which is the CSSOM every engine
 * implements, rather than by spreading the declaration. `[...style]` is what the
 * docs site does and it is fine in a browser, but happy-dom's
 * `CSSStyleDeclaration` is not iterable, so the spread throws under the test
 * environment this repository runs its suite in — a portability bug the test
 * for this function found, and the reason the names are collected BEFORE any is
 * removed: removing shifts every later index.
 */
function declaredTokenNames(style: CSSStyleDeclaration): readonly string[] {
  const names: string[] = [];
  for (let index = 0; index < style.length; index += 1) {
    const name = style.item(index);
    if (name.startsWith('--aui-')) names.push(name);
  }
  return names;
}

function oneOf<T extends string>(values: readonly T[], value: unknown, fallback: T): T {
  return typeof value === 'string' && (values as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/** Reads a stage off untrusted input (a share link, a fixture). Total; never throws. */
export function readStage(value: unknown): StageSettings {
  const raw = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
  const scale = Number(raw['textScale']);
  return {
    theme: oneOf(STAGE_THEMES, raw['theme'], DEFAULT_STAGE.theme),
    density: oneOf(STAGE_DENSITIES, raw['density'], DEFAULT_STAGE.density),
    textScale: Number.isFinite(scale) && scale > 0 ? Math.min(1.6, Math.max(0.85, scale)) : 1,
    motion: oneOf(STAGE_MOTIONS, raw['motion'], DEFAULT_STAGE.motion),
    contrast: oneOf(STAGE_CONTRASTS, raw['contrast'], DEFAULT_STAGE.contrast),
    locale: oneOf(STAGE_LOCALES, raw['locale'], DEFAULT_STAGE.locale),
    palette: oneOf(STAGE_PALETTES, raw['palette'], DEFAULT_STAGE.palette),
  };
}
