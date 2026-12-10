import { describe, it, expect } from 'vitest';
import { AUI_TOKENS } from '@ahling_dev/agent-ui-tokens';
import { readText, unwrapCssLayers } from './source-scan.js';

/**
 * The virtual-colour guard.
 *
 * A component authored against the palette reads eight roles and never learns
 * which palette it was handed. That indirection is only safe if EVERY palette
 * defines EVERY role: a block that omits one does not fail loudly, it silently
 * inherits the neutral value from the base rule — so a `danger` pill keeps a
 * neutral contrast colour and renders grey text on a red fill. Nothing throws,
 * nothing looks broken in review, and the defect ships.
 *
 * That is the failure this file exists to make impossible.
 */

// Read through the `@layer aui.tokens { ... }` wrapper: the neutral-fallback
// assertion below finds the base rule by scanning to the first `\n}`, and the
// layer's own closing brace is the last one in the file.
const css = unwrapCssLayers(readText('packages/tokens/src/root.css'));

const PALETTE_ROLES = [
  '--aui-palette-solid',
  '--aui-palette-contrast',
  '--aui-palette-fg',
  '--aui-palette-subtle',
  '--aui-palette-muted',
  '--aui-palette-emphasized',
  '--aui-palette-border',
  '--aui-palette-focus-ring',
] as const;

/** Top-level `[data-palette='name'] { ... }` rules, by palette name. */
function paletteBlocks(source: string): Map<string, string> {
  const withoutComments = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const found = new Map<string, string>();
  const rule = /\[data-palette=['"]([a-z-]+)['"]\]\s*\{([^}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = rule.exec(withoutComments)) !== null) {
    // noUncheckedIndexedAccess types capture groups as possibly-undefined even
    // though this pattern has two mandatory groups. Skip rather than assert:
    // a `!` here would turn a future regex edit into a runtime undefined.
    const [, name, body] = match;
    if (name === undefined || body === undefined) continue;
    found.set(name, body);
  }
  return found;
}

function declaredNames(body: string): string[] {
  return [...body.matchAll(/(--aui-[a-z0-9-]+)\s*:/g)]
    .map((m) => m[1])
    .filter((name): name is string => name !== undefined);
}

describe('palette contract', () => {
  const blocks = paletteBlocks(css);

  it('ships palettes at all', () => {
    // Guards against the whole file being refactored away and this suite
    // passing vacuously over an empty map.
    expect(blocks.size).toBeGreaterThanOrEqual(5);
  });

  it('every palette role is part of the token contract', () => {
    const missing = PALETTE_ROLES.filter(
      (role) => !(AUI_TOKENS as readonly string[]).includes(role),
    );
    expect(missing, `roles absent from contract.ts: ${missing.join(', ')}`).toEqual([]);
  });

  it.each([...blocks.keys()])('palette %s defines every one of the eight roles', (name) => {
    const declared = declaredNames(blocks.get(name)!);
    const missing = PALETTE_ROLES.filter((role) => !declared.includes(role));
    expect(
      missing,
      `[data-palette='${name}'] omits ${missing.join(', ')} — it would silently inherit the neutral value`,
    ).toEqual([]);
  });

  it.each([...blocks.keys()])('palette %s declares nothing but palette roles', (name) => {
    // A palette block that also sets, say, --aui-text is not a palette any
    // more; it is a theme, and it would leak beyond the components that opted
    // into the palette.
    const stray = declaredNames(blocks.get(name)!).filter(
      (n) => !(PALETTE_ROLES as readonly string[]).includes(n),
    );
    expect(stray, `[data-palette='${name}'] also sets ${stray.join(', ')}`).toEqual([]);
  });

  it('every palette name is a role, never a hue', () => {
    // Same rule the token names follow, for the same reason: `danger` stays
    // true when the tenant accent changes, `red` does not.
    const hues = ['red', 'green', 'blue', 'teal', 'cyan', 'amber', 'violet', 'orange', 'purple', 'pink', 'yellow'];
    const offenders = [...blocks.keys()].filter((name) =>
      hues.some((hue) => name.toLowerCase().includes(hue)),
    );
    expect(offenders, `hue-named palettes: ${offenders.join(', ')}`).toEqual([]);
  });

  it('the neutral fallback is the base rule, not a palette block', () => {
    // Neutral must come from [data-theme] so an element with no [data-palette]
    // still resolves all eight roles. A [data-palette='neutral'] block instead
    // would leave un-opted elements with nothing.
    expect([...blocks.keys()]).not.toContain('neutral');
    const base = /\[data-theme\]\s*\{([\s\S]*?)\n\}/.exec(css.replace(/\/\*[\s\S]*?\*\//g, ''));
    expect(base, 'no [data-theme] base rule found').not.toBeNull();
    const baseBody = base?.[1] ?? '';
    const baseDeclared = declaredNames(baseBody);
    const missing = PALETTE_ROLES.filter((role) => !baseDeclared.includes(role));
    expect(missing, `base rule omits ${missing.join(', ')}`).toEqual([]);
  });
});
