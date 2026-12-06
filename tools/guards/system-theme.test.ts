import { describe, it, expect } from 'vitest';
import { readText } from './source-scan.js';

/**
 * U-162: `[data-theme='system']` must resolve to the LIGHT token set when the
 * OS prefers light, and to the base rule's dark set otherwise.
 *
 * `root.css` is hand-authored — `scripts/build-packages.mts` copies it
 * verbatim, nothing generates the system-light block from the light block —
 * so the truth of "identical to light" cannot be a promise in a comment. This
 * guard parses both blocks and asserts declaration-for-declaration equality:
 * same token names, same values, in a set comparison (order-independent, so
 * reordering either block for readability is not drift).
 */
const css = readText('packages/tokens/src/root.css');
const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');

/** name -> value pairs for the FIRST top-level `[data-theme='name']` block
 * (depth-tracked, not brace-naive) whose body declares at least one --aui- token. */
function themeBlock(source: string, theme: string): Map<string, string> | undefined {
  const needle = new RegExp(`\\[data-theme=['"]${theme}['"]\\]\\s*\\{`);
  let searchFrom = 0;
  for (;;) {
    const m = needle.exec(source.slice(searchFrom));
    if (!m) return undefined;
    const openAt = searchFrom + m.index! + m[0].length;
    let depth = 1;
    let i = openAt;
    for (; i < source.length && depth > 0; i++) {
      if (source[i] === '{') depth++;
      else if (source[i] === '}') depth--;
    }
    const body = source.slice(openAt, i - 1);
    searchFrom = i;
    if (!/--aui-/.test(body)) continue;
    const declarations = new Map<string, string>();
    for (const decl of body.matchAll(/(--aui-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
      declarations.set(decl[1]!, decl[2]!.trim());
    }
    return declarations;
  }
}

/** The `[data-theme='system']` block nested inside a top-level
 * `@media (prefers-color-scheme: light)` rule — depth-tracked so a
 * `[data-theme='system']` selector text appearing anywhere else (the plain
 * `color-scheme: light dark` rule, or in a comment) is not mistaken for it. */
function systemLightBlock(source: string): { mediaPrelude: string; declarations: Map<string, string> } | undefined {
  const mediaRe = /@media\s*\(([^)]*)\)\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = mediaRe.exec(source)) !== null) {
    const openAt = m.index + m[0].length;
    let depth = 1;
    let i = openAt;
    for (; i < source.length && depth > 0; i++) {
      if (source[i] === '{') depth++;
      else if (source[i] === '}') depth--;
    }
    const mediaBody = source.slice(openAt, i - 1);
    const inner = themeBlock(mediaBody, 'system');
    if (inner) return { mediaPrelude: m[1]!.trim(), declarations: inner };
  }
  return undefined;
}

describe('system theme follows the OS (U-162)', () => {
  it('finds a [data-theme="system"] block nested in a media query', () => {
    const found = systemLightBlock(withoutComments);
    expect(found, 'no [data-theme="system"] block found inside any @media rule').toBeDefined();
  });

  it('scopes that block to prefers-color-scheme: light, and nothing broader', () => {
    const found = systemLightBlock(withoutComments)!;
    expect(found.mediaPrelude).toBe('prefers-color-scheme: light');
  });

  it("system-under-light redeclares at least one token (not a vacuous match)", () => {
    const found = systemLightBlock(withoutComments)!;
    expect(found.declarations.size).toBeGreaterThan(0);
  });

  it('system-under-light is declaration-for-declaration identical to [data-theme="light"]', () => {
    const light = themeBlock(withoutComments, 'light');
    const found = systemLightBlock(withoutComments);
    expect(light, 'no [data-theme="light"] block found').toBeDefined();
    expect(found, 'no [data-theme="system"] block found inside prefers-color-scheme: light').toBeDefined();

    const lightNames = [...light!.keys()].sort();
    const systemNames = [...found!.declarations.keys()].sort();
    expect(systemNames, 'token names differ between light and system-under-light').toEqual(lightNames);

    const mismatches: string[] = [];
    for (const [token, lightValue] of light!) {
      const systemValue = found!.declarations.get(token);
      if (systemValue !== lightValue) {
        mismatches.push(`${token}: light="${lightValue}" system(light-media)="${systemValue}"`);
      }
    }
    expect(mismatches, mismatches.join('\n')).toEqual([]);
  });

  it('the plain [data-theme="system"] rule outside any media query still declares both color schemes', () => {
    // Keeping this rule is what makes dark (or no OS preference) the default:
    // only the light half is overridden inside the media query above.
    expect(css).toMatch(/\[data-theme='system'\]\s*\{\s*color-scheme:\s*light\s+dark;\s*\}/);
  });
});
