/**
 * The two axe rules jsdom cannot judge, run where they can be judged. See
 * docs/contributing/visual-regression.md.
 *
 * `tools/guards/a11y.test.ts` sweeps axe over every component in every
 * designed state and prop variant, but it runs under happy-dom, which
 * performs no layout: every element reports a zero box and every computed
 * colour comes back untouched by the cascade. Two rules are therefore
 * disabled there BY NAME rather than silently skipped --
 * `DISABLED_AXE_RULES` in `tools/guards/a11y-harness.ts`:
 *
 * - `color-contrast` needs real rendered pixels to sample foreground against
 *   the background that actually ends up behind it.
 * - `target-size` needs a real box model to measure a hit area.
 *
 * This file is the other half of that pair, and the only place either rule
 * can run at all. `runOnly` restricts axe to exactly those two: everything
 * else axe checks is already covered by the Vitest guard across a far wider
 * sweep (all six states, every enum-prop variant), and re-running it here in
 * a slower browser would duplicate that coverage while making a failure
 * ambiguous about which gate owns it.
 *
 * **Why this is not redundant with the token contrast guard.**
 * `packages/tokens/src/contrast.ts` proves a derivation: given an accent, the
 * on-colour it derives meets AA against that accent. That is a structural
 * guarantee about one pair. It says nothing about whether some other pair --
 * muted text on a raised surface, a series colour on the base ground -- meets
 * AA once the cascade, the theme and the shell have all had their say. Only
 * rendered pixels answer that, and this is where they exist.
 *
 * A violation found here is REPORTED, never suppressed: adjusting a token to
 * make this green is a design decision with a blast radius across every
 * component, and it belongs to its own task with a human in the loop, not to
 * whoever happens to be looking at a red gate.
 */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MATRIX } from './page.js';
import { startHarness } from './harness.js';
import { LAYOUT_RULES } from './layout-rules.js';
import { contrastRatio } from '@ahling_dev/agent-ui-tokens';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * axe-core's prebuilt browser bundle, injected into the page rather than
 * imported. axe is a browser library: it walks the live DOM (piercing shadow
 * roots, which is essential here -- every one of these components puts its
 * real markup inside a shadow boundary) and reads getComputedStyle. It has to
 * execute where the layout is.
 */
const AXE_SOURCE = readFileSync(join(here, '../../node_modules/axe-core/axe.min.js'), 'utf8');

type AxeNode = {
  readonly target: readonly string[];
  readonly failureSummary?: string;
  readonly any: readonly { readonly id: string; readonly data?: unknown }[];
};
type AxeViolation = {
  readonly id: string;
  readonly impact: string | null;
  readonly help: string;
  readonly nodes: readonly AxeNode[];
};

const harness = await startHarness('axe-layout');
const PAGE_URL = harness.pageUrl;
const ENTRY_NAMES = harness.entryNames;

const EXPECTED_CELL_COUNT =
  ENTRY_NAMES.length * MATRIX.themes.length * MATRIX.brands.length * MATRIX.modes.length * MATRIX.states.length;

function cssRgbToHex(value: string): string {
  const match = value.match(/^rgba?\(\s*(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/i);
  if (!match) throw new Error(`Expected a computed rgb() colour, received "${value}"`);
  return `#${match.slice(1, 4)
    .map((part) => Math.round(Number(part)).toString(16).padStart(2, '0'))
    .join('')}`;
}

/**
 * Asserted independently of how many per-cell tests got registered: with ten
 * components today this must be 10 x 3 x 3 x 2 x 2 = 360. A run that evaluates
 * nothing must fail, not pass for lack of anything to disagree with -- the
 * same "no gate may pass vacuously" rule the whole guard suite lives by, and
 * an especially easy trap for a rule-restricted axe run, where "no violations"
 * and "axe never executed" produce identical output.
 */
test('runs the layout rules over the full matrix -- entries x themes x brands x modes x states', () => {
  expect(ENTRY_NAMES.length).toBeGreaterThan(0);
  // Derived, not hand-bumped — the same fix visual.spec.ts got, and missing it
  // here is why this file went red the moment the catalog grew. A floor still
  // pins the real failure: a discovery page finding nothing makes the cell
  // count zero, and a sweep of zero cells checks nothing while passing.
  expect(ENTRY_NAMES.length).toBeGreaterThanOrEqual(10);
  expect(EXPECTED_CELL_COUNT).toBe(ENTRY_NAMES.length * 36);
  // That these are the SAME two rules the Vitest a11y guard disables is
  // asserted in `page.test.ts`, where importing `DISABLED_AXE_RULES` is cheap.
  // See `layout-rules.ts` for why the pair cannot be imported here.
  expect(LAYOUT_RULES).toEqual(['color-contrast', 'target-size']);
});

async function expectLayoutRulesToPass(page: Page, label: string): Promise<void> {
  await page.addScriptTag({ content: AXE_SOURCE });

  const result = await page.evaluate(async (rules) => {
    // @ts-expect-error -- injected into the page by addScriptTag above.
    return (await axe.run(document, {
      runOnly: { type: 'rule', values: rules },
      // resultTypes: axe otherwise collects full node detail for passes and
      // incomplete results too, which on a 180-cell sweep is a great deal of
      // serialisation for output nothing reads.
      resultTypes: ['violations'],
    })) as { violations: AxeViolation[]; testEngine: { version: string } };
  }, LAYOUT_RULES as unknown as string[]);

  // Proof axe actually ran in this cell. Without it, a failure to inject the
  // bundle, or a rule id that axe silently does not recognise, would surface
  // as an empty violations array -- indistinguishable from a clean pass.
  expect(result.testEngine.version).toBeTruthy();

  const violations = result.violations;

  const detail = violations
    .map(
      (violation) =>
        `${violation.id} (${violation.impact ?? 'no impact'}): ${violation.help}\n` +
        violation.nodes
          .map(
            (node) =>
              `    at ${node.target.join(' ')}\n` +
              `      ${(node.failureSummary ?? '').replace(/\n/g, '\n      ')}`,
          )
          .join('\n'),
    )
    .join('\n');

  expect(
    violations,
    `${label} violates a rule that only a real browser can evaluate:\n${detail}\n\n` +
      'Do NOT adjust a token to make this pass. A contrast or hit-area fix reaches every component ' +
      'through the shared token set, so it is its own task with a human in the loop -- see the header ' +
      'of this file.',
  ).toEqual([]);
}

for (const entryName of ENTRY_NAMES) {
  for (const theme of MATRIX.themes) {
    for (const brand of MATRIX.brands) {
      for (const mode of MATRIX.modes) {
        for (const state of MATRIX.states) {
          test(`${entryName} theme=${theme} brand=${brand} mode=${mode} state=${state} passes color-contrast and target-size`, async ({
            page,
          }) => {
            await page.goto(
              `${PAGE_URL}?${new URLSearchParams({ entry: entryName, theme, brand, mode, state })}`,
            );
            // The same readiness signal the screenshot sweep waits on, and
            // load-bearing for the same reason: axe measuring a half-rendered
            // shadow root reports a clean pass because there is nothing there
            // yet, not because the component is accessible.
            await page.waitForFunction(() => document.body.dataset.ready === 'true');
            await expectLayoutRulesToPass(
              page,
              `${entryName} theme=${theme} brand=${brand} mode=${mode} state=${state}`,
            );
          });
        }
      }
    }
  }
}

/**
 * The two text-heavy consumers that regressed when the installer palettes
 * became this package's three theme ladders. The full matrix above protects
 * every catalog entry, but it reports thousands of cells; this small rendered
 * slice keeps the causal signal at the components whose secondary and action
 * text depends on the ladder's composited pixels.
 *
 * The copy comes from each entry's manifest preview, so this neither imports
 * installer CSS nor turns application content into a framework contract. It
 * only proves that the real preview exposes the contrast-sensitive output
 * before axe samples it through the shadow boundary.
 */
const THEME_LADDER_CONSUMERS = [
  {
    entry: 'SourceChips',
    tag: 'aui-source-chips',
    renderedText: ['Read from', 'folder', '12 documents', '+2 more'],
  },
  {
    entry: 'Toast',
    tag: 'aui-toast',
    renderedText: ['Report saved to your workspace.', 'View it', 'Dismiss'],
  },
] as const;

test('names the two theme-ladder consumers whose rendered text is measured below', () => {
  expect(THEME_LADDER_CONSUMERS.map(({ entry }) => entry)).toEqual(['SourceChips', 'Toast']);
});

for (const consumer of THEME_LADDER_CONSUMERS) {
  for (const theme of MATRIX.themes) {
    test(`${consumer.entry} renders its contrast-sensitive output on theme=${theme}`, async ({ page }) => {
      await page.goto(
        `${PAGE_URL}?${new URLSearchParams({
          entry: consumer.entry,
          theme,
          brand: 'inherit-host',
          mode: 'inline',
          state: 'ready',
        })}`,
      );
      await page.waitForFunction(() => document.body.dataset.ready === 'true');

      const rendered = page.locator(consumer.tag);
      await expect(rendered).toHaveCount(1);
      for (const text of consumer.renderedText) {
        await expect(page.getByText(text, { exact: true })).toBeVisible();
      }

      await expectLayoutRulesToPass(page, `${consumer.entry} theme=${theme} rendered-output`);
    });
  }
}

// The failure Plan 4b records: a near-white tenant accent used to reach
// `.state-action` as raw primary text. SurfaceShell's error state always
// renders that action, so this is a small direct sweep of the exposed pair in
// every theme and every brand mode rather than an accent value no component
// happens to paint.
const ADVERSARIAL_ACCENT = '#fefefe';
for (const theme of MATRIX.themes) {
  for (const brand of MATRIX.brands) {
    test(`near-white tenant accent is readable in SurfaceShell theme=${theme} brand=${brand}`, async ({ page }) => {
      await page.goto(
        `${PAGE_URL}?${new URLSearchParams({
          entry: 'SurfaceShell',
          theme,
          brand,
          mode: 'inline',
          state: 'error',
          accent: ADVERSARIAL_ACCENT,
        })}`,
      );
      await page.waitForFunction(() => document.body.dataset.ready === 'true');
      await expectLayoutRulesToPass(page, `near-white tenant accent theme=${theme} brand=${brand}`);
    });
  }
}

test('#44bb22 remains readable on the standalone light brand-forward shell', async ({ page }) => {
  await page.goto(
    `${PAGE_URL}?${new URLSearchParams({
      entry: 'SurfaceShell',
      theme: 'light',
      brand: 'brand-forward',
      mode: 'inline',
      state: 'error',
      accent: '#44bb22',
    })}`,
  );
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await expect(page.locator('aui-surface-shell')).toHaveCount(1);
  await expectLayoutRulesToPass(page, '#44bb22 standalone light brand-forward shell');
});

test('SurfaceShell is mounted stand-alone and never nested inside harness chrome', async ({ page }) => {
  await page.goto(
    `${PAGE_URL}?${new URLSearchParams({
      entry: 'SurfaceShell',
      theme: 'light',
      brand: 'brand-forward',
      mode: 'inline',
      state: 'error',
    })}`,
  );
  await page.waitForFunction(() => document.body.dataset.ready === 'true');
  await expect(page.locator('aui-surface-shell')).toHaveCount(1);
  await expect(page.locator('aui-surface-shell aui-surface-shell')).toHaveCount(0);
});

test.describe('SurfaceShell stretches each stretchable projected entry across its inline axis', () => {
  // These interaction primitives deliberately use `:host { display: contents }`
  // so their positioned popup never contributes a document-flow box.
  const boxlessHosts = new Set(['Canvas', 'CommandPalette', 'Dialog', 'Drawer', 'Menu', 'Popover', 'Tooltip']);
  const intrinsicHosts = new Set(['UnreadDot']);
  const projectedEntries = ENTRY_NAMES.filter(
    (entry) => entry !== 'SurfaceShell' && !boxlessHosts.has(entry) && !intrinsicHosts.has(entry),
  );

  test('discovers at least one stretchable surface', () => {
    expect(projectedEntries.length).toBeGreaterThan(0);
  });

  for (const entry of projectedEntries) {
    test(`${entry} fills the visible shell slot`, async ({ page }) => {
      await page.goto(
        `${PAGE_URL}?${new URLSearchParams({
          entry,
          theme: 'light',
          brand: 'brand-forward',
          mode: 'inline',
          state: 'ready',
        })}`,
      );
      await page.waitForFunction(() => document.body.dataset.ready === 'true');

      const layout = await page.locator('aui-surface-shell').evaluate((shell) => {
        const slot = shell.shadowRoot!.querySelector<HTMLSlotElement>('slot:not([hidden])')!;
        const assigned = slot.assignedElements();
        return {
          assignedCount: assigned.length,
          viewportWidth: window.innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          shellWidth: shell.getBoundingClientRect().width,
          slotWidth: slot.getBoundingClientRect().width,
          projectedWidth: assigned[0]?.getBoundingClientRect().width ?? 0,
        };
      });

      expect(layout.assignedCount, `${entry} must be the shell's one projected surface`).toBe(1);
      expect(layout.projectedWidth, `${entry} must fill the shell's visible slot`).toBe(
        layout.slotWidth,
      );
      expect(layout.shellWidth, `${entry}'s branded shell must fit the viewport`).toBe(
        layout.viewportWidth,
      );
      expect(layout.documentWidth, `${entry}'s branded shell must not overflow`).toBe(
        layout.viewportWidth,
      );
    });
  }
});

test('shell-only density and text scale recompute the rendered derived values', async ({ page }) => {
  async function readScale(query: Record<string, string>) {
    await page.goto(`${PAGE_URL}?${new URLSearchParams(query)}`);
    await page.waitForFunction(() => document.body.dataset.ready === 'true');
    return page.locator('aui-surface-shell').evaluate((shell) => {
      const shellStyle = getComputedStyle(shell);
      const rootStyle = getComputedStyle(document.documentElement);
      const state = shell.shadowRoot!.querySelector<HTMLElement>('.state')!;
      const detail = shell.shadowRoot!.querySelector<HTMLElement>('.state-detail')!;
      const stateStyle = getComputedStyle(state);
      return {
        rootDensity: rootStyle.getPropertyValue('--aui-density').trim(),
        rootTextScale: rootStyle.getPropertyValue('--aui-text-scale').trim(),
        shellDensity: shellStyle.getPropertyValue('--aui-density').trim(),
        shellTextScale: shellStyle.getPropertyValue('--aui-text-scale').trim(),
        gap: Number.parseFloat(stateStyle.gap),
        padding: Number.parseFloat(stateStyle.paddingTop),
        caption: Number.parseFloat(getComputedStyle(detail).fontSize),
      };
    });
  }

  const base = await readScale({
    entry: 'SurfaceShell', theme: 'light', brand: 'inherit-host', mode: 'inline', state: 'error',
  });
  const local = await readScale({
    entry: 'SurfaceShell', theme: 'light', brand: 'inherit-host', mode: 'inline', state: 'error',
    density: 'compact', textScale: '1.6',
  });

  expect(local.rootDensity).toBe('1');
  expect(local.rootTextScale).toBe('1');
  expect(local.shellDensity).toBe('0.85');
  expect(local.shellTextScale).toBe('1.6');
  expect(local.gap / base.gap).toBeCloseTo(0.85, 2);
  expect(local.padding / base.padding).toBeCloseTo(0.85, 2);
  expect(local.caption / base.caption).toBeCloseTo(1.6, 2);
});

for (const theme of MATRIX.themes) {
  for (const brand of MATRIX.brands) {
    test(`near-white accent keeps the focused shell visible theme=${theme} brand=${brand}`, async ({ page }) => {
      await page.goto(
        `${PAGE_URL}?${new URLSearchParams({
          entry: 'SurfaceShell', theme, brand, mode: 'inline', state: 'error', accent: ADVERSARIAL_ACCENT,
        })}`,
      );
      await page.waitForFunction(() => document.body.dataset.ready === 'true');
      const shell = page.locator('aui-surface-shell');
      await shell.evaluate((element) => element.setAttribute('tabindex', '0'));
      await page.keyboard.press('Tab');

      const focus = await shell.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          focused: element.matches(':focus-visible'),
          outlineColor: style.outlineColor,
          outlineStyle: style.outlineStyle,
          outlineWidth: style.outlineWidth,
          pageBackground: getComputedStyle(document.body).backgroundColor,
          primary: style.getPropertyValue('--aui-color-primary').trim(),
        };
      });
      expect(focus.focused).toBe(true);
      expect(focus.outlineStyle).toBe('solid');
      expect(Number.parseFloat(focus.outlineWidth)).toBeGreaterThanOrEqual(2);
      // Near-white is already the safe choice on dark grounds; on light it
      // must be derived away from the raw accent. The ratio assertion below
      // is the governing proof in both cases.
      if (theme === 'light') {
        expect(cssRgbToHex(focus.outlineColor)).not.toBe(focus.primary.toLowerCase());
      }
      expect(contrastRatio(cssRgbToHex(focus.outlineColor), cssRgbToHex(focus.pageBackground))).toBeGreaterThanOrEqual(4.5);
    });
  }
}

test('StatusPill success label has AA contrast on the light palette wash', async ({ page }) => {
  await page.goto(`${PAGE_URL}?entry=StatusPill&theme=light&brand=inherit-host&mode=inline&state=ready`);
  await page.waitForFunction(() => document.body.dataset.ready === 'true');

  const pill = page.locator('aui-status-pill');
  await pill.evaluate(element => element.setAttribute('tone', 'success'));
  await expect(pill).toHaveAttribute('data-palette', 'success');
  await expect(pill.locator('[part=label]')).toBeVisible();
  await expectLayoutRulesToPass(page, 'StatusPill success on the light palette wash');
});
