/**
 * The axe rules that need a real browser, named in one place.
 *
 * These are exactly the rules `tools/guards/a11y-harness.ts` disables, for
 * exactly that reason: happy-dom performs no layout, so `color-contrast` has
 * no rendered pixels to sample and `target-size` has no box to measure.
 * `tools/visual/axe-layout.spec.ts` runs them here instead, under `runOnly`.
 *
 * The pair is duplicated rather than imported from `a11y-harness.ts` because
 * that module pulls in `lit` and the a2ui package for its mounting helpers,
 * and the Playwright spec runs in a plain Node process that is not the bundler
 * those component imports need. So the constant lives here, with no imports at
 * all, and `page.test.ts` asserts under Vitest -- where importing the guard IS
 * cheap -- that the two lists are still identical.
 *
 * That assertion is the point. Without it the two halves could drift into
 * "disabled over there, never run over here", which reads as covered from
 * either side alone and is the precise hole this file exists to close.
 */
export const LAYOUT_RULES = ['color-contrast', 'target-size'] as const;

/**
 * WCAG 1.4.11 Non-text Contrast, and why it is NOT in `LAYOUT_RULES`.
 *
 * MEASURED 2026-09-07, against `axe-core` 4.13.0 as pinned in this repo:
 *
 *     axe.run(document, { runOnly: { type: 'rule', values: ['non-text-contrast'] } })
 *     -> Error: unknown rule `non-text-contrast` in options.runOnly
 *
 * **axe-core ships no automated rule for 1.4.11.** Its only contrast rules are
 * `color-contrast` and `color-contrast-enhanced`, both of which are 1.4.3/1.4.6
 * TEXT rules; non-text contrast exists in Deque's commercial guided tests, not
 * in the open-source engine. So this criterion was not "running vacuously in
 * the happy-dom sweep and never in a browser" -- it was running NOWHERE, and
 * adding the name here would not have started it: `axe.run` throws on an
 * unknown rule id, so the whole layout sweep would have gone red for a reason
 * that had nothing to do with any component.
 *
 * The criterion is therefore enforced by this repo, in two halves that need
 * each other:
 *
 * - `tools/guards/non-text-contrast.test.ts` measures the boundary TOKENS --
 *   every `--aui-line-*` and every `--aui-palette-border` value, in every
 *   theme, composited over both grounds. It parses `root.css`, so it proves
 *   what the contract SAYS.
 * - `tools/visual/non-text-contrast.spec.ts` measures the RENDERED pixels --
 *   it walks every shadow root in the real catalog and finds the borders that
 *   actually resolve to those tokens through the cascade. It runs in Chromium,
 *   so it proves what a browser DOES with them, including through `color-mix()`
 *   and `light-dark()`, which no source parser can evaluate.
 *
 * If a future axe-core adds the rule, wire it into `LAYOUT_RULES` and
 * `DISABLED_AXE_RULES` together -- `page.test.ts` asserts the engine still
 * lacks it, so that day arrives as a red test rather than as nobody noticing.
 */
export const NON_TEXT_CONTRAST_RULE = 'non-text-contrast' as const;

/** WCAG 2.1 SC 1.4.11. Mirrors `meetsNonTextAA` in the tokens package. */
export const NON_TEXT_CONTRAST_MIN_RATIO = 3;

/**
 * The boundary tokens the rendered sweep holds to the floor, and the one it
 * exempts.
 *
 * Named as tokens rather than as components on purpose. The sweep matches a
 * rendered border colour against the value each of these RESOLVES to on that
 * element, so it checks exactly the boundaries this contract owns wherever the
 * catalog paints them, and stays silent about a border sourced from some other
 * token -- which is a finding to report, not a failure to attribute to the
 * line ladder.
 */
export const NON_TEXT_CONTRAST_BOUNDARY_TOKENS = [
  '--aui-line-subtle',
  '--aui-line-strong',
  '--aui-palette-border',
] as const;

/** Decoration. 1.4.11 exempts it; see the token contract for the split. */
export const NON_TEXT_CONTRAST_EXEMPT_TOKEN = '--aui-line-hairline';
