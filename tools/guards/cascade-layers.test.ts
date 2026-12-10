import { describe, it, expect, beforeAll } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getCatalog } from '@ahling_dev/agent-ui-core';
import {
  COMPONENT_LAYER_OPEN,
  LAYER_ORDER_STATEMENT,
  isComponentStylesheet,
  stripCssComments,
  wrapInComponentLayer,
} from '../../scripts/css-layer.mts';
import { loadRealCatalog } from './load-real-components.js';
import { collectFiles, readText, unwrapCssLayers, REPO_ROOT } from './source-scan.js';

/**
 * The cascade-layer contract (U-102).
 *
 * Two layers, one published order, and one deliberate exception:
 *
 * - `root.css` states `@layer aui.tokens, aui.components;` before any rule
 *   and wraps its own rules in `aui.tokens`.
 * - Every component stylesheet ships inside `aui.components`, applied where
 *   the CSS text enters a bundle (scripts/css-layer.mts) rather than by eighty
 *   files each remembering a wrapper.
 * - The host adapters stay UNLAYERED, because unlayered CSS beats every layer:
 *   a host adapter has to win over this package whichever order the two
 *   stylesheets are loaded in. Layering them would take that away.
 *
 * The order statement is the load-bearing half. Without it the layer order is
 * whatever order a host's bundler happens to emit the two stylesheets in, and
 * `aui.components` could end up losing to `aui.tokens` on one consumer's
 * build and winning on another's.
 */

const rootCss = readText('packages/tokens/src/root.css');

/**
 * Prelude text sitting at the top level of `css` outside `@layer <layer> { }`.
 *
 * Depth-tracked, and comment- and order-statement-stripped first, so the only
 * thing it can report is a real rule that escaped the wrapper. Empty means the
 * whole stylesheet is inside the layer.
 */
export function cssOutsideLayer(css: string, layer: string): string[] {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@layer\s+[^{};]*;/g, '');
  const offenders: string[] = [];
  let pending = '';
  let i = 0;
  while (i < source.length) {
    if (source[i] !== '{') {
      pending += source[i];
      i++;
      continue;
    }
    const prelude = pending.trim();
    if (prelude !== `@layer ${layer}`) offenders.push(prelude);
    let depth = 1;
    let j = i + 1;
    for (; j < source.length && depth > 0; j++) {
      if (source[j] === '{') depth++;
      else if (source[j] === '}') depth--;
    }
    pending = '';
    i = j;
  }
  if (pending.trim() !== '') offenders.push(pending.trim());
  return offenders;
}

/**
 * The source/dist directory a catalog entry is built from.
 *
 * Derived from `name`, not `tagName`: a tag may be shorter than its class
 * (`DiffView` registers as `aui-diff`), while the generator pins the
 * directory to the kebab-cased PascalName. Getting this wrong is loud — the
 * assertion below reports a missing bundle rather than passing over one.
 */
export function componentDirectory(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

/** How many times a bundle opens the component layer. Shipped answer: once. */
export function componentLayerOpenings(bundle: string): number {
  return bundle.split(COMPONENT_LAYER_OPEN).length - 1;
}

describe('root.css publishes the layer order', () => {
  it('states the order before any rule', () => {
    const withoutComments = rootCss.replace(/\/\*[\s\S]*?\*\//g, '').trimStart();
    expect(withoutComments.startsWith(LAYER_ORDER_STATEMENT)).toBe(true);
  });

  it('names both layers, tokens first', () => {
    expect(LAYER_ORDER_STATEMENT).toBe('@layer aui.tokens, aui.components;');
  });

  it('leaves no rule outside @layer aui.tokens', () => {
    expect(cssOutsideLayer(rootCss, 'aui.tokens'), 'unlayered top-level rules').toEqual([]);
  });

  it('still declares the contract inside the layer — the wrapper did not eat the file', () => {
    // Vacuity pin. `cssOutsideLayer` is satisfied by an EMPTY layer just as
    // happily as by the real one, so assert the body is still there.
    const inside = unwrapCssLayers(rootCss);
    expect(inside).toContain('--aui-surface-base:');
    expect(inside).toContain("[data-theme='truedark']");
    expect(inside.length).toBeGreaterThan(rootCss.length - 1500);
  });
});

describe('cssOutsideLayer (string inputs)', () => {
  it('reports a rule that never entered the layer', () => {
    expect(cssOutsideLayer(':root { --a: 1; }', 'aui.tokens')).toEqual([':root']);
  });

  it('reports a rule left outside an otherwise-layered file', () => {
    const planted = '@layer aui.tokens {\n:root { --a: 1; }\n}\n[data-theme="light"] { --a: 2; }\n';
    expect(cssOutsideLayer(planted, 'aui.tokens')).toEqual(['[data-theme="light"]']);
  });

  it('reports a rule wrapped in the WRONG layer', () => {
    expect(cssOutsideLayer('@layer other {\n:root { --a: 1; }\n}\n', 'aui.tokens')).toEqual([
      '@layer other',
    ]);
  });

  it('accepts the layered shape, comments and order statement included', () => {
    const good = '/* c */\n@layer aui.tokens, aui.components;\n@layer aui.tokens {\n:root { --a: 1; }\n@media (x) { :root { --b: 2; } }\n}\n';
    expect(cssOutsideLayer(good, 'aui.tokens')).toEqual([]);
  });
});

describe('unwrapCssLayers (string inputs)', () => {
  it('returns the layer body', () => {
    expect(unwrapCssLayers('@layer a {\n:root { --x: 1; }\n}\n').trim()).toBe(':root { --x: 1; }');
  });

  it('does not stop at the first nested closing brace', () => {
    const css = '@layer a {\n:root { --x: 1; }\n[data-theme] { --y: 2; }\n}\n';
    expect(unwrapCssLayers(css)).toContain('--y: 2');
  });

  it('drops the order statement', () => {
    expect(unwrapCssLayers('@layer a, b;\n:root { --x: 1; }\n')).not.toContain('@layer');
  });

  it('leaves unlayered CSS byte-identical', () => {
    const css = ':root { --x: 1; }\n@media (y) { :root { --z: 2; } }\n';
    expect(unwrapCssLayers(css)).toBe(css);
  });
});

describe('the host adapters stay unlayered', () => {
  const adapters = collectFiles('packages/tokens/src/adapters', ['.css']);

  it('finds the adapters at all', () => {
    expect(adapters.length).toBeGreaterThanOrEqual(2);
  });

  it.each(adapters.map((file) => [file.slice(REPO_ROOT.length + 1), file]))(
    '%s declares no @layer — unlayered is what makes a host adapter win',
    (_label, file) => {
      const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(css).not.toContain('@layer');
    },
  );
});

describe('every component stylesheet ships in aui.components', () => {
  beforeAll(async () => {
    await loadRealCatalog();
  }, 20_000);

  it('reads a real catalog', () => {
    expect(getCatalog().length).toBeGreaterThan(50);
  });

  it('wraps both of every catalog component\'s stylesheets in its built bundle', () => {
    // TWO openings, and the number is exact rather than a floor: a component
    // bundle inlines its OWN stylesheet and the shared `state-styles.css` that
    // all eighty adopt as their first sheet. One opening means a sheet escaped
    // the loader and ships unlayered — which for the shared one would silently
    // put it above every component's own state rules; three means something
    // nested a wrapper inside another.
    const EXPECTED_OPENINGS = 2;
    const offenders: string[] = [];
    for (const entry of getCatalog()) {
      const dir = componentDirectory(entry.name);
      const bundle = join(REPO_ROOT, 'packages/core/dist/components', dir, `${dir}.js`);
      if (!existsSync(bundle)) {
        offenders.push(`${entry.name}: no built bundle at ${dir}/${dir}.js`);
        continue;
      }
      const openings = componentLayerOpenings(readFileSync(bundle, 'utf8'));
      if (openings !== EXPECTED_OPENINGS) {
        offenders.push(
          `${entry.name}: opens the layer ${openings} times, expected ${EXPECTED_OPENINGS}`,
        );
      }
    }
    expect(
      offenders,
      // `pnpm test` runs `build:packages` before vitest (through
      // verify:api-contract), which is what puts the esbuild bundles under
      // dist/. A bare `tsc -b` overwrites them with per-file transpiler
      // output, where the stylesheet is still an unresolved `?inline` import
      // and no wrapper exists yet -- rebuild before reading anything into a
      // failure here.
      `${offenders.join('\n')}\n(dist must come from \`pnpm build:packages\`)`,
    ).toEqual([]);
  });

  it('claims every catalog component\'s stylesheet, whatever dist currently holds', () => {
    // Build-order-independent half of the dist assertion above. `packages/core`
    // compiles to the same `dist/` esbuild bundles into, so a bare `tsc -b` run
    // after a build leaves per-file transpiler output there and the assertion
    // above reports every component at once. This one reads the SOURCE through
    // the loader's own two functions instead, so a component the path matcher
    // stops claiming -- a new catalog entry outside the components tree, a
    // renamed directory, a stylesheet the wrapper would nest twice -- is caught
    // on any working tree, freshly built or not.
    const offenders: string[] = [];
    for (const entry of getCatalog()) {
      const dir = componentDirectory(entry.name);
      const source = join(REPO_ROOT, 'packages/core/src/components', dir, `${dir}.css`);
      if (!existsSync(source)) {
        offenders.push(`${entry.name}: no stylesheet at ${dir}/${dir}.css`);
        continue;
      }
      if (!isComponentStylesheet(source)) {
        offenders.push(`${entry.name}: the loader does not claim ${dir}/${dir}.css`);
        continue;
      }
      const openings = componentLayerOpenings(wrapInComponentLayer(readFileSync(source, 'utf8')));
      if (openings !== 1) offenders.push(`${entry.name}: wraps the layer ${openings} times`);
    }
    expect(offenders, offenders.join('\n')).toEqual([]);
  });

  it('claims the shared state stylesheet too — a shared default must not outrank the components', () => {
    // `state-styles.css` is the one component stylesheet outside a component
    // directory. Unlayered it would beat every component's own state rules on
    // every property it declares, whatever their specificity and whatever
    // order they were adopted in, which is the opposite of what a default is.
    const shared = join(REPO_ROOT, 'packages/core/src/state-styles.css');
    expect(existsSync(shared), 'packages/core/src/state-styles.css').toBe(true);
    expect(isComponentStylesheet(shared)).toBe(true);
    expect(isComponentStylesheet(`${shared}?inline`)).toBe(true);
    const css = readFileSync(shared, 'utf8');
    expect(css).not.toContain('@layer');
    expect(componentLayerOpenings(wrapInComponentLayer(css))).toBe(1);
    // Vacuity pin: the shared sheet is only worth layering while it declares
    // the rules every component's state block leans on.
    expect(css).toContain('.state[data-kind]');
  });

  it('leaves the wrapper out of the SOURCE stylesheets — it is applied on load', () => {
    // Eighty files each remembering a wrapper is the thing this design avoids.
    // A hand-written one would also nest inside the loader's, which is what
    // the "exactly once" count above would then report.
    const offenders = collectFiles('packages/core/src/components', ['.css']).filter((file) =>
      readFileSync(file, 'utf8').includes('@layer'),
    );
    expect(offenders, `hand-written @layer in: ${offenders.join(', ')}`).toEqual([]);
  });
});

/**
 * The one loader that deliberately does NOT wrap: Vitest.
 *
 * happy-dom's CSS parser has no cascade-layer support. It reads `@layer x {`
 * as an unknown at-rule and then drops every style rule nested inside it — its
 * parser only pushes a rule onto the sheet when there is no parent rule
 * (`node_modules/happy-dom/lib/css/utilities/CSSParser.js`). Wrapping on this
 * path would therefore not layer the component CSS in a test, it would DELETE
 * it: every component would render unstyled while the suite claimed to be
 * reading what ships. Serving the authored source keeps the declarations the
 * tests assert against present and unmoved, and the shipped bundles are
 * asserted against `dist/` above rather than through this loader.
 *
 * Both halves of that reasoning are pinned here, so the exemption fails loudly
 * the day happy-dom learns the syntax — at which point the Vite-side wrapper
 * should come back.
 */
describe('the Vitest CSS path is exempt, because happy-dom cannot read a layer', () => {
  function ruleCount(css: string): number {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const count = (style as HTMLStyleElement).sheet?.cssRules.length ?? 0;
    style.remove();
    return count;
  }

  it('parses unlayered rules', () => {
    expect(ruleCount(':host { color: red; } .x { color: blue; }')).toBe(2);
  });

  it('drops every rule nested in a layer — wrapping here would delete the CSS', () => {
    expect(ruleCount(`${COMPONENT_LAYER_OPEN} :host { color: red; } .x { color: blue; } }`)).toBe(0);
  });

  it('serves the authored source, so the tests read declarations rather than nothing', async () => {
    const [file] = collectFiles('packages/core/src/components', ['.css']);
    const module = (await import(/* @vite-ignore */ `${file}?inline`)) as { default: string };
    expect(componentLayerOpenings(module.default)).toBe(0);
    expect(module.default).toContain(':host');
  });

  it('registers no layer plugin in vitest.config.ts', () => {
    // Coupled deliberately: re-adding the plugin without deleting this
    // exemption fails here rather than silently blanking every stylesheet.
    // Matched on the import specifier and the factory name rather than on
    // `css-layer`, which the config's own comment names when it explains why.
    const config = readText('vitest.config.ts');
    expect(config).not.toContain("from './scripts/css-layer");
    expect(config).not.toContain('componentCssLayer');
  });
});

describe('wrapInComponentLayer (string inputs)', () => {
  it('wraps once', () => {
    expect(componentLayerOpenings(wrapInComponentLayer(':host { color: red; }'))).toBe(1);
  });

  it('is idempotent — a second pass cannot nest the layer inside itself', () => {
    const once = wrapInComponentLayer(':host { color: red; }');
    expect(wrapInComponentLayer(once)).toBe(once);
    expect(componentLayerOpenings(wrapInComponentLayer(once))).toBe(1);
  });

  it('keeps the declarations', () => {
    expect(wrapInComponentLayer(':host { color: red; }')).toContain(':host { color: red; }');
  });

  it('only claims component stylesheets', () => {
    expect(isComponentStylesheet('/repo/packages/core/src/components/button/button.css')).toBe(true);
    expect(isComponentStylesheet('/repo/packages/core/src/components/button/button.css?inline')).toBe(
      true,
    );
    // root.css wraps itself, and an adapter must stay unlayered.
    expect(isComponentStylesheet('/repo/packages/tokens/src/root.css')).toBe(false);
    expect(isComponentStylesheet('/repo/packages/tokens/src/adapters/a2ui.css')).toBe(false);
    expect(isComponentStylesheet('/repo/packages/core/src/components/button/button.ts')).toBe(false);
  });
});

/**
 * The other half of what the loader does: the comments stay in the source and
 * do not go into a bundle.
 *
 * A component stylesheet is inlined as a STRING, so no JS minifier ever
 * touches it — 91 KB of author prose across the catalog would otherwise be
 * downloaded by every consumer and charged against the 12 KB per-component
 * budget. Pinned in both directions: the transform must remove comments and
 * only comments, the shipped bundle must not carry one, and Vitest must still
 * be served the authored file so a guard can read what an author wrote.
 */
describe('component stylesheets ship without their comments', () => {
  it('removes a comment', () => {
    expect(stripCssComments('/* why */\n:host { color: red; }')).toBe('\n:host { color: red; }');
  });

  it('removes a comment that spans lines', () => {
    expect(stripCssComments(':host {\n  /* a\n  b */\n  color: red;\n}')).toBe(
      ':host {\n  \n  color: red;\n}',
    );
  });

  it('leaves a comment-free stylesheet byte-identical', () => {
    const css = ':host { color: red; }\n@media (x) { .y { color: blue; } }\n';
    expect(stripCssComments(css)).toBe(css);
  });

  it('removes only comments — every declaration survives', () => {
    const css = '/* c */.a { color: red; }/* d */.b { color: blue; }';
    expect(stripCssComments(css)).toBe('.a { color: red; }.b { color: blue; }');
  });

  it('holds the precondition: no catalog stylesheet writes a comment delimiter inside a string or a url()', () => {
    // The transform is a regex, so it is only safe while `/*` cannot appear
    // where CSS means it literally. This is the assertion that keeps it safe,
    // and it fails on the day someone writes `content: "/*"`.
    const offenders: string[] = [];
    for (const file of collectFiles('packages/core/src/components', ['.css'])) {
      const css = readFileSync(file, 'utf8');
      for (const [literal] of css.matchAll(/("[^"\n]*"|'[^'\n]*'|url\([^)]*\))/g)) {
        if (literal.includes('/*') || literal.includes('*/')) {
          offenders.push(`${file.slice(REPO_ROOT.length + 1)}: ${literal}`);
        }
      }
    }
    expect(offenders, offenders.join('\n')).toEqual([]);
  });

  it('leaves no stylesheet comment in a built bundle', () => {
    // Read from dist rather than re-running the transform, so this reports
    // what a consumer actually downloads. Every component's own stylesheet is
    // inlined into its own bundle, so one distinctive comment from each source
    // is enough — and the sweep is the whole catalog, not a sample.
    const offenders: string[] = [];
    for (const entry of getCatalog()) {
      const dir = componentDirectory(entry.name);
      const bundle = join(REPO_ROOT, 'packages/core/dist/components', dir, `${dir}.js`);
      const source = join(REPO_ROOT, 'packages/core/src/components', dir, `${dir}.css`);
      if (!existsSync(bundle) || !existsSync(source)) continue;
      const comments = [...readFileSync(source, 'utf8').matchAll(/\/\*[\s\S]*?\*\//g)]
        .map(([text]) => text)
        .filter((text) => text.length > 24);
      const shipped = readFileSync(bundle, 'utf8');
      for (const comment of comments) {
        // Compare on a single unbroken run of the comment's own words: the
        // bundle holds the stylesheet as an escaped string literal, so a
        // newline inside a comment is `\n` there and a whole-comment match
        // would pass vacuously.
        const [longestWordRun] = comment.split('\n').sort((a, b) => b.length - a.length);
        if (longestWordRun !== undefined && longestWordRun.length > 24 && shipped.includes(longestWordRun)) {
          offenders.push(`${entry.name}: ships ${JSON.stringify(longestWordRun.slice(0, 60))}`);
          break;
        }
      }
    }
    expect(
      offenders,
      `${offenders.join('\n')}\n(dist must come from \`pnpm build:packages\`)`,
    ).toEqual([]);
  });

  it('still serves Vitest the authored file, comments included', () => {
    // The exemption above keeps the layer wrapper off this path; the comments
    // ride along with it. A guard that scans a stylesheet reads what the
    // author wrote, not what the consumer downloads.
    const withComments = collectFiles('packages/core/src/components', ['.css']).filter((file) =>
      readFileSync(file, 'utf8').includes('/*'),
    );
    expect(withComments.length).toBeGreaterThan(10);
  });
});
