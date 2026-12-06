/**
 * WCAG 2.1 relative luminance and contrast ratio.
 *
 * A tenant or a person picks an accent; the library derives the foreground.
 * That derivation is why no personalization axis can produce an unreadable
 * surface — the user chooses a colour, never a colour pair.
 */

const DARK_ON = '#000000';
const LIGHT_ON = '#ffffff';

type Rgb = readonly [number, number, number];

function parseHex(hex: string): Rgb {
  const cleaned = hex.trim().replace(/^#/, '');
  const full =
    cleaned.length === 3
      ? cleaned.split('').map((c) => c + c).join('')
      : cleaned;
  if (!/^[0-9a-f]{6}$/i.test(full)) {
    throw new Error(`Expected a hex colour like #3dd6d0, received "${hex}"`);
  }
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function formatHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((channelValue) => channelValue.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * Mixes two opaque sRGB colours with the same channel interpolation CSS
 * `color-mix(in srgb, foreground <weight>, background)` uses.
 *
 * Keeping this next to the contrast functions lets personalization validate
 * the actual brand-forward shell ground instead of the untinted surface that
 * sits underneath it.
 */
export function mixHex(
  foreground: string,
  background: string,
  foregroundWeight: number,
): string {
  if (!Number.isFinite(foregroundWeight) || foregroundWeight < 0 || foregroundWeight > 1) {
    throw new Error('An sRGB mix weight must be between 0 and 1.');
  }

  const front = parseHex(foreground);
  const back = parseHex(background);
  return formatHex([
    Math.round(front[0] * foregroundWeight + back[0] * (1 - foregroundWeight)),
    Math.round(front[1] * foregroundWeight + back[1] * (1 - foregroundWeight)),
    Math.round(front[2] * foregroundWeight + back[2] * (1 - foregroundWeight)),
  ]);
}

function channel(value: number): number {
  const sr = value / 255;
  return sr <= 0.04045 ? sr / 12.92 : Math.pow((sr + 0.055) / 1.055, 2.4);
}

function relativeLuminanceRgb([r, g, b]: Rgb): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatioRgb(a: Rgb, b: Rgb): number {
  const la = relativeLuminanceRgb(a);
  const lb = relativeLuminanceRgb(b);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

export function relativeLuminance(hex: string): number {
  return relativeLuminanceRgb(parseHex(hex));
}

export function contrastRatio(a: string, b: string): number {
  return contrastRatioRgb(parseHex(a), parseHex(b));
}

export function meetsAA(a: string, b: string): boolean {
  return contrastRatio(a, b) >= 4.5;
}

/**
 * WCAG 2.1 SC 1.4.11 Non-text Contrast — 3:1, not 4.5:1.
 *
 * The threshold that was missing. `meetsAA` above is the BODY TEXT floor, and
 * measuring a border with it either fails every reasonable hairline or, more
 * commonly, gets skipped entirely — which is what happened: until this
 * function existed the package had no non-text threshold at all, so no guard
 * could state the rule, and every UI boundary in the light theme sat between
 * 1.23:1 and 1.87:1 with nothing red anywhere (`--aui-line-subtle` #d8cfbc
 * measured 1.44:1 on `--aui-surface-base`).
 *
 * 1.4.11 governs the visual information needed to IDENTIFY a component or a
 * state — an input's edge, a checkbox's box, a selected tab's indicator — and
 * the graphical objects needed to understand content. It deliberately does NOT
 * govern decoration: a rule between two rows of a table that carries no
 * identity is exempt, which is what `--aui-line-hairline` is for. Splitting
 * the two into separate tokens is what lets a guard hold this line without
 * forcing every ornament to 3:1.
 */
export function meetsNonTextAA(a: string, b: string): boolean {
  return contrastRatio(a, b) >= 3;
}

/**
 * The rendered colour of a translucent paint laid over an opaque ground.
 *
 * A border declared `rgba(29, 42, 58, 0.62)` or
 * `color-mix(in srgb, <accent> 75%, transparent)` has no contrast ratio of its
 * own — only its COMPOSITE against the surface behind it does, and that is a
 * different number on `--aui-surface-base` than on `--aui-surface-raised`.
 * Measuring the un-composited literal is how a translucent boundary token
 * passes a check it does not actually meet.
 *
 * Alpha compositing over an opaque backdrop is exactly the same channel
 * interpolation `mixHex` already performs for `color-mix`, so this is that
 * function under the name the call site means, not a second model of blending.
 */
export function compositeOver(paint: string, ground: string, alpha: number): string {
  return mixHex(paint, ground, alpha);
}

/** The readable foreground for a background, chosen by whichever wins on ratio. */
export function deriveOnColor(background: string): typeof DARK_ON | typeof LIGHT_ON {
  return contrastRatio(background, DARK_ON) >= contrastRatio(background, LIGHT_ON)
    ? DARK_ON
    : LIGHT_ON;
}

/**
 * The closest readable version of an accent when it is painted as text.
 *
 * `deriveOnColor` solves the inverse pair: it chooses black or white text for
 * an accent used as a background. A light tenant accent used as *text* on a
 * light surface needs the accent itself stepped toward black instead. We keep
 * its hue as far as the 8-bit sRGB grid permits, moving one representable step
 * at a time toward the endpoint that has the best worst-case contrast across
 * every supplied surface.
 */
function deriveAccentTextColorRgb(accent: string, backgrounds: readonly Rgb[]): string {
  if (backgrounds.length === 0) {
    throw new Error('Deriving accent-as-text requires at least one surface colour.');
  }

  const source = parseHex(accent);
  const normalizedAccent = formatHex(source);
  // Validate every background before returning early, so a malformed surface
  // never hides behind an already-readable accent.
  if (backgrounds.every((background) => contrastRatioRgb(source, background) >= 4.5)) {
    return normalizedAccent;
  }

  const endpoints = [DARK_ON, LIGHT_ON] as const;
  const endpoint = endpoints.reduce((best, candidate) => {
    const bestMinimum = Math.min(
      ...backgrounds.map((background) => contrastRatioRgb(parseHex(best), background)),
    );
    const candidateMinimum = Math.min(
      ...backgrounds.map((background) => contrastRatioRgb(parseHex(candidate), background)),
    );
    return candidateMinimum > bestMinimum ? candidate : best;
  });
  const [endR, endG, endB] = parseHex(endpoint);

  // There are only 255 possible movements after rounding to a CSS hex colour.
  // Searching that finite set is clearer and safer than stopping a floating
  // point binary search on a colour that rounds back below AA.
  for (let step = 1; step <= 255; step += 1) {
    const amount = step / 255;
    const candidate = formatHex([
      Math.round(source[0] + (endR - source[0]) * amount),
      Math.round(source[1] + (endG - source[1]) * amount),
      Math.round(source[2] + (endB - source[2]) * amount),
    ]);
    const candidateRgb = parseHex(candidate);
    if (backgrounds.every((background) => contrastRatioRgb(candidateRgb, background) >= 4.5)) {
      return candidate;
    }
  }

  // Pure black or white always meets AA against the same-side surface groups
  // this package passes in. Reaching this means a caller supplied mutually
  // incompatible light and dark grounds as one group, which needs two tokens
  // rather than silently publishing an unreadable colour.
  throw new Error('No single accent-as-text colour can meet AA on every supplied surface.');
}

export function deriveAccentTextColor(accent: string, backgrounds: readonly string[]): string {
  return deriveAccentTextColorRgb(accent, backgrounds.map(parseHex));
}

/**
 * Derives accent text against both the ordinary surfaces and their exact CSS
 * `color-mix(in srgb, accent <weight>, surface)` brand-forward grounds.
 *
 * The mixed channels deliberately remain fractional. Serialising the ground
 * to an 8-bit hex colour first can turn a 4.48 browser result into a 4.50
 * rounded-model result and select text that misses AA in the rendered shell.
 */
export function deriveAccentTextColorForBrandSurfaces(
  accent: string,
  surfaces: readonly string[],
  accentWeight: number,
): string {
  if (!Number.isFinite(accentWeight) || accentWeight < 0 || accentWeight > 1) {
    throw new Error('An sRGB mix weight must be between 0 and 1.');
  }
  const front = parseHex(accent);
  const backgrounds = surfaces.flatMap((surface) => {
    const back = parseHex(surface);
    const mixed: Rgb = [
      front[0] * accentWeight + back[0] * (1 - accentWeight),
      front[1] * accentWeight + back[1] * (1 - accentWeight),
      front[2] * accentWeight + back[2] * (1 - accentWeight),
    ];
    return [back, mixed];
  });
  return deriveAccentTextColorRgb(accent, backgrounds);
}

/** Exact rendered ratio for an opaque sRGB brand-forward mix. */
export function contrastRatioAgainstMix(
  foreground: string,
  accent: string,
  surface: string,
  accentWeight: number,
): number {
  const front = parseHex(accent);
  const back = parseHex(surface);
  const mixed: Rgb = [
    front[0] * accentWeight + back[0] * (1 - accentWeight),
    front[1] * accentWeight + back[1] * (1 - accentWeight),
    front[2] * accentWeight + back[2] * (1 - accentWeight),
  ];
  return contrastRatioRgb(parseHex(foreground), mixed);
}
