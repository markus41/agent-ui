import {
  deriveAccentTextColor,
  deriveAccentTextColorForBrandSurfaces,
  deriveOnColor,
  mixHex,
  TOKEN_DEFAULTS,
  type AuiToken,
} from '../../packages/tokens/dist/index.js';

type Preset = {
  name: string;
  scheme: 'light' | 'dark';
  base: string;
  raised: string;
  sunken: string;
  ink: string;
  muted: string;
  accent: string;
};

export const THEME_PRESETS = [
  { name: 'Porcelain', scheme: 'light', base: '#eef4fb', raised: '#fcfdff', sunken: '#e4edf7', ink: '#17263d', muted: '#52637a', accent: '#234dcc' },
  { name: 'Botanical', scheme: 'light', base: '#edf3e8', raised: '#fbfdf8', sunken: '#e1eadc', ink: '#203429', muted: '#506653', accent: '#17654c' },
  { name: 'Rosewater', scheme: 'light', base: '#f9edf1', raised: '#fffcfd', sunken: '#f3e2e9', ink: '#41253a', muted: '#715367', accent: '#ab2b68' },
  { name: 'Sandstone', scheme: 'light', base: '#f8f1df', raised: '#fffcf5', sunken: '#eee5cf', ink: '#3e2e24', muted: '#6b5947', accent: '#a34722' },
  { name: 'Iris', scheme: 'light', base: '#f1edfc', raised: '#fdfbff', sunken: '#eae2fa', ink: '#2f2548', muted: '#62567a', accent: '#6340b6' },
  { name: 'Deep Sea', scheme: 'dark', base: '#0b2029', raised: '#142e3a', sunken: '#071821', ink: '#eaf8fa', muted: '#9fbfc8', accent: '#52dfdf' },
  { name: 'Pine', scheme: 'dark', base: '#111f17', raised: '#1a2d21', sunken: '#0a160e', ink: '#edf8e8', muted: '#adbfab', accent: '#a7e678' },
  { name: 'Ember', scheme: 'dark', base: '#261713', raised: '#38231c', sunken: '#1b100d', ink: '#fff3e9', muted: '#ceafa2', accent: '#ff9e65' },
  { name: 'Blackberry', scheme: 'dark', base: '#221529', raised: '#33203d', sunken: '#180e20', ink: '#faeffb', muted: '#cab0cf', accent: '#eea5e0' },
  { name: 'Blue Hour', scheme: 'dark', base: '#171b2c', raised: '#232941', sunken: '#101423', ink: '#f2f4ff', muted: '#aeb9d4', accent: '#a7b6ff' },
] satisfies readonly Preset[];

const STATUS_TEXT = [
  '--aui-color-success', '--aui-color-danger', '--aui-color-warning-text', '--aui-color-info',
] as const;

function statusText(grounds: readonly string[]) {
  return STATUS_TEXT.map((name) => [name, deriveAccentTextColor(TOKEN_DEFAULTS[name], grounds)]);
}

export function presetTokens({ base, raised, sunken, ink, muted, accent }: Preset): Partial<Record<AuiToken, string>> {
  const grounds = [base, raised, sunken];
  const washedGrounds = [...grounds, ...grounds.map((surface) => mixHex(ink, surface, 0.1))];
  const readingGrounds = [...washedGrounds, ...washedGrounds.map((surface) => mixHex(accent, surface, 0.13))];
  const accentText = deriveAccentTextColorForBrandSurfaces(accent, washedGrounds, 0.13);
  const mutedText = deriveAccentTextColor(muted, readingGrounds);
  const softText = deriveAccentTextColor(mixHex(ink, mutedText, 0.68), readingGrounds);
  return {
    ...Object.fromEntries(statusText(readingGrounds)),
    '--aui-surface-base': base,
    '--aui-surface-raised': raised,
    '--aui-surface-sunken': sunken,
    '--aui-surface-soft': 'color-mix(in srgb, var(--aui-text) 3%, transparent)',
    '--aui-surface-strong': 'color-mix(in srgb, var(--aui-text) 10%, transparent)',
    '--aui-text': ink,
    '--aui-text-soft': softText,
    '--aui-text-muted': mutedText,
    '--aui-color-primary': accent,
    '--aui-color-primary-text': accentText,
    '--aui-color-on-primary': deriveOnColor(accent),
    '--aui-focus-ring': 'var(--aui-color-primary-text)',
    '--aui-line-hairline': 'color-mix(in srgb, var(--aui-text) 15%, transparent)',
    '--aui-line-subtle': mutedText,
    '--aui-line-strong': softText,
    '--aui-state-hover': 'color-mix(in srgb, var(--aui-text) 6%, transparent)',
    '--aui-state-pressed': 'color-mix(in srgb, var(--aui-text) 12%, transparent)',
    '--aui-palette-solid': mutedText,
    '--aui-palette-contrast': deriveOnColor(mutedText),
    '--aui-palette-fg': 'var(--aui-text-soft)',
    '--aui-palette-subtle': 'color-mix(in srgb, var(--aui-text) 4%, transparent)',
    '--aui-palette-muted': 'color-mix(in srgb, var(--aui-text) 8%, transparent)',
    '--aui-palette-emphasized': 'color-mix(in srgb, var(--aui-text) 14%, transparent)',
    '--aui-palette-focus-ring': 'var(--aui-focus-ring)',
  };
}
