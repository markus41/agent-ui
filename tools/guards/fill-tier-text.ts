/**
 * The fill-tier-as-text rule (#173).
 *
 * A status colour has two jobs and they need two values. `--aui-color-warning`
 * is chosen to be recognisable as a FILL — a dot, a bar, a border — where
 * contrast is judged against the shape's own area. Set the same value as
 * `color:` on small text and it is judged against the page instead, which is
 * the contrast failure `--aui-color-warning-text` exists to prevent. The
 * repository already states the distinction by shipping the `-text` variant;
 * this guard is what stops a component reaching past it.
 *
 * WHY THE ENFORCED TIERS ARE AN EXPLICIT LIST AND NOT DERIVED FROM root.css.
 * Deriving them — "enforce every tier that has a `-text` variant" — is the
 * tempting one-liner and it is a trap on a shared branch. Measured on
 * `integration/agent-workbench-w1` when this guard was written: 110 `color:`
 * declarations under `packages/**` use a fill tier, and only 2 use a tier
 * that has a `-text` variant today, because root.css ships `-text` for
 * `primary` and `warning` only. The other 108 are `danger` (~90), `success`
 * (~10) and `info` (~3).
 *
 * So a derived trigger means that whenever someone adds a `-text` variant for
 * any of those tiers, this guard reddens every one of that tier's call sites
 * in the same commit — a gate failure for every lane on the tree, caused by a
 * token addition that reads as additive and harmless. `danger` alone is ~90
 * files. No such addition is scheduled (the dark-badge work is a brand-block
 * retune, #174, and adds no `-text` token), which is precisely why the
 * hazard would go unnoticed until it fired.
 *
 * So enabling a tier is a deliberate act, made in this file, by whoever is
 * also correcting that tier's call sites in the same change. Adding a token
 * stays safe; turning it into a rule is the reviewed step.
 *
 * The rule is intentionally narrow — `color:` only. `border-color`,
 * `background`, `fill` and the rest are the fill tier used AS a fill, which
 * is what it is for.
 */

/**
 * Tiers this guard enforces today.
 *
 * To add one: confirm `--aui-color-<tier>-text` exists in
 * `packages/tokens/src/root.css`, correct every `color:` site for that tier,
 * and add it here in the same commit. The test asserts the first of those
 * three, so a tier listed without its token fails loudly rather than passing
 * vacuously.
 */
export const ENFORCED_TIERS = ['warning'] as const;

/** Every tier that is a fill colour, enforced or not. Used for reporting. */
export const FILL_TIERS = ['warning', 'success', 'danger', 'info'] as const;

export interface FillTierTextViolation {
  /** Repo-relative path of the stylesheet. */
  readonly file: string;
  /** 1-indexed line the declaration sits on. */
  readonly line: number;
  /** The tier used, e.g. `warning`. */
  readonly tier: string;
  /** The token that should have been used instead. */
  readonly expected: string;
  /** The offending declaration, trimmed. */
  readonly text: string;
}

/**
 * Matches a `color:` declaration whose value reaches for a fill-tier token.
 *
 * `(?<![-\w])color` is the whole reason this is not a naive `color:` search:
 * without it, `border-color:`, `background-color:`, `caret-color:`,
 * `outline-color:` and `border-inline-start-color:` all match, and every one
 * of those is the fill tier being used correctly. The negative lookbehind
 * rejects any preceding hyphen or word character, so only the standalone
 * `color` property is considered.
 *
 * The token is matched up to `,` or `)` so a fallback value —
 * `var(--aui-color-warning, #f2b544)`, which is how nearly every component
 * in this repo writes it — is still caught.
 */
const DECLARATION = /(?<![-\w])color\s*:\s*[^;{}]*?var\(\s*(--aui-color-([a-z]+))\s*[,)]/g;

/**
 * Strips comments so a rule written out in prose inside a `/* *\/` block does
 * not count as a violation. Deliberately not a full parser: this guard reads
 * declarations, and CSS comments are the only construct that can make a
 * declaration appear where none exists.
 */
function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '));
}

/**
 * Every enforced-tier violation in one stylesheet.
 *
 * @param css Stylesheet text.
 * @param file Repo-relative path, used only to label the result.
 * @param tiers Tiers to enforce; defaults to {@link ENFORCED_TIERS}.
 */
export function findFillTierTextViolations(
  css: string,
  file: string,
  tiers: readonly string[] = ENFORCED_TIERS,
): FillTierTextViolation[] {
  const enforced = new Set(tiers);
  const source = stripComments(css);
  const violations: FillTierTextViolation[] = [];

  for (const match of source.matchAll(DECLARATION)) {
    const token = match[1];
    const tier = match[2];

    // Both groups are non-optional in the pattern, so a match always fills
    // them; the check is here because `noUncheckedIndexedAccess` types them
    // as possibly-undefined and a non-null assertion would hide a real
    // pattern change behind a `!`.
    if (token === undefined || tier === undefined) continue;

    // The `-text` variant's own tier group also reads `warning`, because the
    // group stops at the first hyphen. Compare the WHOLE token instead: only
    // the bare tier token is a violation, and `--aui-color-warning-text`
    // must fall through here rather than be reported as its own fix.
    if (token !== `--aui-color-${tier}`) continue;
    if (!enforced.has(tier)) continue;

    const upTo = source.slice(0, match.index ?? 0);
    const line = upTo.split('\n').length;
    const rawLine = css.split('\n')[line - 1] ?? '';

    violations.push({
      file,
      line,
      tier,
      expected: `--aui-color-${tier}-text`,
      text: rawLine.trim(),
    });
  }

  return violations;
}

/** One human-readable line per violation, for the test's failure message. */
export function formatViolation(violation: FillTierTextViolation): string {
  return (
    `${violation.file}:${violation.line} uses --aui-color-${violation.tier} as text; ` +
    `use var(${violation.expected}) — the bare tier is the fill value and is not ` +
    `contrast-safe as small text. (${violation.text})`
  );
}
