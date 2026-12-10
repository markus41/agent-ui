/**
 * WCAG 1.4.11 on RENDERED borders, in a real browser.
 *
 * `tools/guards/non-text-contrast.test.ts` measures the boundary tokens by
 * parsing `root.css`: it proves what the contract SAYS. It cannot prove what a
 * browser DOES with it -- `--aui-palette-border` is a `color-mix()` over a
 * `var()` that resolves differently under every `[data-palette]`, and
 * `--aui-color-primary-text` is a `light-dark()` pair that only a rendering
 * engine with a `color-scheme` resolves. A model of the cascade agreeing with
 * itself is not evidence about the cascade.
 *
 * So this file walks the real catalog, every component in every theme, pierces
 * every shadow root, and finds the elements that actually paint a border. For
 * each one it composites the border colour and the backdrop the way the
 * compositor does, and measures with this package's own `contrastRatio()`.
 *
 * **WHY IT MATCHES ON TOKEN VALUE RATHER THAN ON COMPONENT NAME.** A border
 * drawn from `--aui-surface-strong` or a palette wash is not this contract's
 * boundary ladder, and failing the line tokens for it would attribute someone
 * else's defect to them. Every candidate border is compared against what
 * `--aui-line-subtle`, `--aui-line-strong` and `--aui-palette-border`
 * RESOLVE TO on that same element, so the sweep checks exactly the boundaries
 * this contract owns, wherever the catalog paints them, and reports the rest
 * as an observation. `--aui-line-hairline` is matched too, and exempted:
 * 1.4.11 governs what identifies a control, not ornament.
 *
 * **THE VACUITY PIN MATTERS MORE HERE THAN ANYWHERE.** "Found no violation"
 * and "found no border at all" produce identical output, and a selector that
 * stopped piercing shadow roots would produce the second while looking like
 * the first. Every cell asserts it inspected elements, and the run as a whole
 * asserts it matched a floor number of real boundary borders.
 */
import { test, expect } from '@playwright/test';
import { MATRIX } from './page.js';
import { startHarness } from './harness.js';
import {
  NON_TEXT_CONTRAST_MIN_RATIO,
  NON_TEXT_CONTRAST_BOUNDARY_TOKENS,
  NON_TEXT_CONTRAST_EXEMPT_TOKEN,
} from './layout-rules.js';
import { contrastRatio, compositeOver } from '@ahling_dev/agent-ui-tokens';

const harness = await startHarness('non-text-contrast');
const PAGE_URL = harness.pageUrl;
const ENTRY_NAMES = harness.entryNames;

type BorderSample = {
  /** Which contract token this border's colour resolved from. */
  readonly token: string;
  readonly where: string;
  readonly side: string;
  /** `#rrggbb` plus the coverage it was painted at. */
  readonly hex: string;
  readonly alpha: number;
  /** The opaque colour behind it, already flattened. */
  readonly ground: string;
};

type CellResult = {
  readonly inspected: number;
  readonly withBorders: number;
  readonly samples: BorderSample[];
  /** Borders whose colour matched no contract line/palette-border token. */
  readonly otherSource: number;
};

/**
 * Runs inside the page. Deliberately self-contained: Playwright serialises
 * this function's source into the browser, so it can close over nothing.
 */
function collectBorders(config: {
  boundaryTokens: string[];
  exemptToken: string;
}): CellResult {
  const { boundaryTokens, exemptToken } = config;
  const trackedTokens = [...boundaryTokens, exemptToken];

  function parseColour(value: string): { rgb: [number, number, number]; alpha: number } | null {
    const match = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/i.exec(
      value.trim(),
    );
    if (!match) return null;
    return {
      rgb: [Number(match[1]), Number(match[2]), Number(match[3])].map(Math.round) as [
        number,
        number,
        number,
      ],
      alpha: match[4] === undefined ? 1 : Number(match[4]),
    };
  }

  function toHex(rgb: readonly number[]): string {
    return `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
  }

  function over(
    front: readonly number[],
    frontAlpha: number,
    back: readonly number[],
  ): [number, number, number] {
    return [0, 1, 2].map((i) => front[i]! * frontAlpha + back[i]! * (1 - frontAlpha)) as [
      number,
      number,
      number,
    ];
  }

  /** The element's parent in the FLATTENED tree -- across shadow boundaries. */
  function flatParent(node: Element): Element | null {
    if (node.parentElement) return node.parentElement;
    const root = node.getRootNode();
    return root instanceof ShadowRoot ? root.host : null;
  }

  /**
   * The opaque colour behind an element -- OUTSIDE it, not under it.
   *
   * Walks up the flattened tree compositing every translucent background it
   * passes, because a border on a `background: transparent` panel inside a
   * tinted card is judged against the card, not against nothing.
   *
   * The element's OWN fill is deliberately excluded, and that is a decision
   * rather than an omission. 1.4.11 asks whether the boundary is
   * distinguishable from the ADJACENT colour -- the surroundings the control
   * has to be picked out of. Counting the element's own fill instead reports a
   * primary-filled button as a failure whenever its border does not contrast
   * with its own orange, which is InterruptPrompt's submit button: the control
   * is perfectly identifiable there because the FILL does the identifying, and
   * failing the line ladder for it would attribute a non-defect to it.
   */
  function backdropOf(node: Element): [number, number, number] {
    const stack: { rgb: [number, number, number]; alpha: number }[] = [];
    let current: Element | null = flatParent(node);
    while (current) {
      const fill = parseColour(getComputedStyle(current).backgroundColor);
      if (fill && fill.alpha > 0) {
        stack.push(fill);
        if (fill.alpha >= 1) break;
      }
      current = flatParent(current);
    }
    let result: [number, number, number] = [255, 255, 255];
    for (let i = stack.length - 1; i >= 0; i--) {
      result = over(stack[i]!.rgb, stack[i]!.alpha, result);
    }
    return result;
  }

  function describe(node: Element): string {
    const parts: string[] = [];
    let current: Element | null = node;
    for (let depth = 0; current && depth < 4; depth++) {
      const classes = typeof current.className === 'string' && current.className
        ? `.${current.className.trim().split(/\s+/).join('.')}`
        : '';
      parts.unshift(`${current.localName}${classes}`);
      current = flatParent(current);
    }
    return parts.join(' > ');
  }

  /** Every element in the document, piercing every shadow root. */
  function allElements(root: ParentNode): Element[] {
    const found: Element[] = [];
    for (const node of root.querySelectorAll('*')) {
      found.push(node);
      if (node.shadowRoot) found.push(...allElements(node.shadowRoot));
    }
    return found;
  }

  const SIDES = ['top', 'right', 'bottom', 'left'] as const;
  /**
   * Elements the DOM will accept a child into but HTML never renders one in.
   * A probe appended to an `<input>` is not laid out, so its computed colour
   * is not the one this subtree would paint. Their nearest rendered ancestor
   * carries the same values -- custom properties inherit, and a void element
   * does not carry `[data-palette]` -- so the probe goes there instead.
   */
  const VOID_ELEMENTS = new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
    'link', 'meta', 'param', 'source', 'track', 'wbr',
  ]);

  const samples: BorderSample[] = [];
  let withBorders = 0;
  let otherSource = 0;

  const elements = allElements(document);
  for (const element of elements) {
    const style = getComputedStyle(element);
    if (style.visibility === 'hidden' || style.display === 'none') continue;
    const box = element.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) continue;

    // Find the painted borders FIRST. Resolving four tokens costs a probe
    // element and a style recalculation each, and the overwhelming majority
    // of elements in a catalog page paint no border at all.
    const borders: { side: string; colour: { rgb: [number, number, number]; alpha: number } }[] = [];
    for (const side of SIDES) {
      const width = Number.parseFloat(style.getPropertyValue(`border-${side}-width`));
      const lineStyle = style.getPropertyValue(`border-${side}-style`);
      if (!(width > 0) || lineStyle === 'none' || lineStyle === 'hidden') continue;
      const colour = parseColour(style.getPropertyValue(`border-${side}-color`));
      if (!colour || colour.alpha === 0) continue;
      borders.push({ side, colour });
    }
    if (borders.length === 0) continue;
    withBorders++;

    // What each tracked token resolves to ON THIS ELEMENT. Read per element:
    // [data-palette] and [data-theme] both change these per subtree.
    const probeHost = VOID_ELEMENTS.has(element.localName)
      ? flatParent(element) ?? document.body
      : element;
    const resolved = new Map<string, { rgb: [number, number, number]; alpha: number }>();
    for (const token of trackedTokens) {
      if (!style.getPropertyValue(token).trim()) continue;
      // A custom property's computed value is its declared TEXT, not a
      // colour: `color-mix(...)` comes back as written, and `light-dark()`
      // unresolved. Painting it onto a throwaway element inside this subtree
      // is what makes the browser evaluate it -- which is the whole reason
      // this half of the check has to run in a browser at all.
      const probe = document.createElement('span');
      probe.style.color = `var(${token})`;
      probe.style.position = 'absolute';
      probe.style.pointerEvents = 'none';
      probeHost.append(probe);
      const parsed = parseColour(getComputedStyle(probe).color);
      probe.remove();
      if (parsed) resolved.set(token, parsed);
    }

    for (const { side, colour } of borders) {
      let matched: string | null = null;
      for (const [token, value] of resolved) {
        const sameRgb = value.rgb.every((channel, i) => Math.abs(channel - colour.rgb[i]!) <= 1);
        if (sameRgb && Math.abs(value.alpha - colour.alpha) <= 0.02) {
          matched = token;
          break;
        }
      }
      if (matched === null) {
        otherSource++;
        continue;
      }

      samples.push({
        token: matched,
        where: describe(element),
        side,
        hex: toHex(colour.rgb),
        alpha: colour.alpha,
        ground: toHex(backdropOf(element)),
      });
    }
  }

  return { inspected: elements.length, withBorders, samples, otherSource };
}

for (const entryName of ENTRY_NAMES) {
  for (const theme of MATRIX.themes) {
    test(`${entryName} theme=${theme} paints no boundary below 3:1`, async ({ page }) => {
      await page.goto(
        `${PAGE_URL}?${new URLSearchParams({
          entry: entryName,
          theme,
          brand: 'inherit-host',
          mode: 'inline',
          state: 'ready',
        })}`,
      );
      await page.waitForFunction(() => document.body.dataset.ready === 'true');

      const result = await page.evaluate(collectBorders, {
        boundaryTokens: [...NON_TEXT_CONTRAST_BOUNDARY_TOKENS],
        exemptToken: NON_TEXT_CONTRAST_EXEMPT_TOKEN,
      });

      // Proof the walk reached the component at all. A shadow-piercing query
      // that stopped piercing would report zero borders and zero violations,
      // which is indistinguishable from a clean pass.
      expect(
        result.inspected,
        `${entryName} theme=${theme}: the DOM walk found nothing to inspect`,
      ).toBeGreaterThan(3);

      const failures: string[] = [];
      for (const sample of result.samples) {
        if (sample.token === NON_TEXT_CONTRAST_EXEMPT_TOKEN) continue;
        const rendered = compositeOver(sample.hex, sample.ground, sample.alpha);
        const ratio = contrastRatio(rendered, sample.ground);
        if (ratio < NON_TEXT_CONTRAST_MIN_RATIO) {
          failures.push(
            `${sample.token} on ${sample.where} (border-${sample.side}) renders ${rendered} ` +
              `on ${sample.ground} = ${ratio.toFixed(2)}:1`,
          );
        }
      }

      expect(
        failures,
        `${entryName} theme=${theme} paints a control boundary below WCAG 1.4.11's ` +
          `${NON_TEXT_CONTRAST_MIN_RATIO}:1:\n${failures.join('\n')}\n\n` +
          'The boundary ladder is --aui-line-hairline (ornament, exempt) / ' +
          '--aui-line-subtle (control boundary) / --aui-line-strong (emphasis). ' +
          'A decorative rule belongs on the hairline rung, not on a re-tuned line token.',
      ).toEqual([]);
    });
  }
}

/**
 * THE POSITIVE CONTROL, and the reason it is a test of its own rather than a
 * total accumulated across the sweep: `fullyParallel` gives each spec file's
 * tests to several worker PROCESSES, so a module-level counter would only ever
 * see one worker's share and a floor over it would be a coin flip. One cell,
 * one process, one deterministic number.
 *
 * Without this, "no violation" and "the DOM walk matched nothing" produce the
 * same green -- and the second is the likelier failure, because every part of
 * the match (piercing shadow roots, probing a custom property into a real
 * colour, comparing rgb within tolerance) is a place the instrument can die
 * quietly.
 */
test('the sweep really matches boundary borders -- it is not passing over an empty set', async ({
  page,
}) => {
  const bordered = ['TextInput', 'Card', 'DataGrid', 'Callout'].filter((name) =>
    ENTRY_NAMES.includes(name),
  );
  expect(bordered.length, 'the catalog registered none of the known bordered surfaces').toBeGreaterThan(0);

  let matched = 0;
  let inspected = 0;
  for (const entry of bordered) {
    await page.goto(
      `${PAGE_URL}?${new URLSearchParams({
        entry, theme: 'light', brand: 'inherit-host', mode: 'inline', state: 'ready',
      })}`,
    );
    await page.waitForFunction(() => document.body.dataset.ready === 'true');
    const result = await page.evaluate(collectBorders, {
      boundaryTokens: [...NON_TEXT_CONTRAST_BOUNDARY_TOKENS],
      exemptToken: NON_TEXT_CONTRAST_EXEMPT_TOKEN,
    });
    inspected += result.withBorders;
    matched += result.samples.filter((s) => s.token !== NON_TEXT_CONTRAST_EXEMPT_TOKEN).length;
  }

  expect(inspected, 'no element in any bordered surface painted a border at all').toBeGreaterThan(0);
  expect(
    matched,
    `walked ${bordered.join(', ')} and matched ${matched} borders to a boundary token out of ` +
      `${inspected} bordered elements -- the token match is dead, so the sweep proves nothing`,
  ).toBeGreaterThan(0);
});

test('sweeps the whole catalog in every theme, and names the tokens it holds', () => {
  expect(ENTRY_NAMES.length).toBeGreaterThanOrEqual(10);
  expect(MATRIX.themes).toEqual(['light', 'dark', 'truedark']);
  expect([...NON_TEXT_CONTRAST_BOUNDARY_TOKENS]).toEqual([
    '--aui-line-subtle',
    '--aui-line-strong',
    '--aui-palette-border',
  ]);
  expect(NON_TEXT_CONTRAST_EXEMPT_TOKEN).toBe('--aui-line-hairline');
  expect(NON_TEXT_CONTRAST_MIN_RATIO).toBe(3);
});
