import { cssParts } from '../lib/css-parts.mts';
import type { ThemeColorGroup } from '../lib/theme-color-groups.mts';

declare const AUI_DOCS_THEME_GROUPS: readonly ThemeColorGroup[];
export const groups = AUI_DOCS_THEME_GROUPS;

const COLOR_FUNCTIONS = new Set([
  'rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch',
  'color', 'color-mix', 'light-dark', 'calc', 'min', 'max', 'clamp',
]);

export type CssColor = string & { readonly __brand: 'CssColor' };

export function isCssColor(value: unknown): value is CssColor {
  if (typeof value !== 'string' || value.length > 256) return false;
  if (!/^[a-z0-9#.,%+*/()\s-]+$/i.test(value) || /\/\*|\b(?:currentcolor|initial|inherit|unset|revert|revert-layer)\b/i.test(value)) return false;
  for (const [, name] of value.matchAll(/([a-z][a-z0-9-]*)\s*\(/gi)) {
    if (!COLOR_FUNCTIONS.has(name.toLowerCase())) return false;
  }
  return CSS.supports('color', value);
}

export function shadowParts(value: string) {
  return cssParts(value, ',').map((layer) => cssParts(layer, ' '));
}

export function shadowColor(parts: readonly string[] = []): string {
  return parts.find((part) => CSS.supports('color', part)) ?? '';
}

export function paintShadow(layers: readonly string[][], edits: ReadonlyMap<string, CssColor>, token: string) {
  return layers.map((parts, index) => {
    const edited = edits.get(`${token}:${index}`);
    if (!edited) return parts.join(' ');
    const prior = shadowColor(parts);
    return [...parts.filter((part) => part !== prior), edited].join(' ');
  }).join(', ');
}

type Swatch = { hex: string; alpha: number };

export function createColorReader() {
  const probe = document.createElement('span');
  probe.hidden = true;
  document.body.append(probe);

  // The native picker uses sRGB. Let the browser convert CSS Color 4,
  // light-dark() and color-mix() through a one-pixel sample.
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const samples = new Map<string, Swatch>();

  return (value: string): Swatch => {
    probe.style.color = '';
    probe.style.color = value;
    const computed = getComputedStyle(probe).color;
    const cached = samples.get(computed);
    if (cached) return cached;
    if (!context) return { hex: '#000000', alpha: 1 };

    context.clearRect(0, 0, 1, 1);
    context.fillStyle = computed;
    context.fillRect(0, 0, 1, 1);
    const alpha = context.getImageData(0, 0, 1, 1).data[3] / 255;
    const opaque = `rgb(from ${computed} r g b / 1)`;
    if (alpha < 1 && CSS.supports('color', opaque)) {
      context.fillStyle = opaque;
      context.fillRect(0, 0, 1, 1);
    }
    const channels = context.getImageData(0, 0, 1, 1).data.slice(0, 3);
    const hex = '#' + Array.from(channels, (channel) => channel.toString(16).padStart(2, '0')).join('');
    const swatch = { hex, alpha };
    if (samples.size >= 128) samples.clear();
    samples.set(computed, swatch);
    return swatch;
  };
}

export function pickerValue(hex: string, alpha: number): string {
  return alpha === 1 ? hex : `rgb(from ${hex} r g b / ${Number(alpha.toFixed(3))})`;
}
