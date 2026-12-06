import { describe, it, expect } from 'vitest';
import {
  ENFORCED_TIERS,
  FILL_TIERS,
  findFillTierTextViolations,
  formatViolation,
} from './fill-tier-text.js';
import { collectFiles, readText, REPO_ROOT } from './source-scan.js';

/**
 * The fill-tier-as-text guard (#173).
 *
 * Three things are pinned here and they are not the same thing:
 *
 * 1. The rule FIRES on the defect — proven against a fixture, not a live
 *    component. A live file gets corrected and a red case pointed at it
 *    quietly stops testing anything; the fixture cannot be fixed out from
 *    under the test.
 * 2. The rule STAYS QUIET on every correct use — the fill tier as a fill, the
 *    `-text` variant as text, an unenforced tier, and a declaration written
 *    inside a comment. A guard proven only to fire is a guard nobody has
 *    shown to be safe to turn on.
 * 3. The TREE is clean. Without this the first two pass forever while the
 *    repository drifts.
 *
 * And one guard on the guard: every enforced tier must actually have its
 * `-text` token in root.css, so a tier cannot be enabled against a variant
 * that does not exist and pass by never matching anything.
 */

const FIXTURES = 'fixtures/guards/fill-tier-text';

describe('the rule fires on the defect', () => {
  it('flags a fill tier used as text, with and without a fallback value', () => {
    const css = readText(`${FIXTURES}/violating.css`);

    const violations = findFillTierTextViolations(css, 'violating.css');

    expect(violations).toHaveLength(2);
    expect(violations.map((v) => v.tier)).toEqual(['warning', 'warning']);
    expect(violations.map((v) => v.expected)).toEqual([
      '--aui-color-warning-text',
      '--aui-color-warning-text',
    ]);
  });

  it('names the file, the line and the fix in its message', () => {
    const css = readText(`${FIXTURES}/violating.css`);

    const violations = findFillTierTextViolations(css, 'violating.css');
    const first = violations[0];
    if (first === undefined) throw new Error('the violating fixture stopped violating');
    const message = formatViolation(first);

    // The line number is the half that makes a gate failure actionable, so it
    // is asserted rather than assumed: an off-by-one from comment stripping
    // would still produce a plausible-looking message.
    expect(first.line).toBe(8);
    expect(message).toContain('violating.css:8');
    expect(message).toContain('var(--aui-color-warning-text)');
  });
});

describe('the rule stays quiet on every correct use', () => {
  it('passes the clean fixture', () => {
    const css = readText(`${FIXTURES}/clean.css`);

    expect(findFillTierTextViolations(css, 'clean.css')).toEqual([]);
  });

  it.each([
    ['border-color', '.a { border-color: var(--aui-color-warning); }'],
    ['background-color', '.a { background-color: var(--aui-color-warning); }'],
    ['caret-color', '.a { caret-color: var(--aui-color-warning); }'],
    ['outline-color', '.a { outline-color: var(--aui-color-warning); }'],
    ['border-inline-start-color', '.a { border-inline-start-color: var(--aui-color-warning); }'],
    ['-webkit-text-fill-color', '.a { -webkit-text-fill-color: var(--aui-color-warning); }'],
  ])('does not mistake %s for the color property', (_property, css) => {
    expect(findFillTierTextViolations(css, 'inline.css')).toEqual([]);
  });

  it('does not flag the -text variant it is asking for', () => {
    const css = '.a { color: var(--aui-color-warning-text); }';

    expect(findFillTierTextViolations(css, 'inline.css')).toEqual([]);
  });

  it('does not flag a tier that is not enforced', () => {
    const css = '.a { color: var(--aui-color-danger, #ea8270); }';

    expect(findFillTierTextViolations(css, 'inline.css')).toEqual([]);
    // ...and flags the same declaration once that tier IS enforced, so the
    // silence above is the enforced-tier list doing its job rather than the
    // pattern failing to match.
    expect(findFillTierTextViolations(css, 'inline.css', ['danger'])).toHaveLength(1);
  });
});

describe('the enforced-tier list', () => {
  it('is a subset of the fill tiers', () => {
    for (const tier of ENFORCED_TIERS) {
      expect(FILL_TIERS).toContain(tier);
    }
  });

  /**
   * A tier enabled without its `-text` token would pass every test above by
   * never matching a fixable declaration — the rule would be asking authors
   * to use a token that does not exist. Enabling a tier means the token
   * landed first.
   */
  it('only names tiers whose -text token exists in root.css', () => {
    const rootCss = readText('packages/tokens/src/root.css');

    for (const tier of ENFORCED_TIERS) {
      expect(rootCss).toContain(`--aui-color-${tier}-text`);
    }
  });
});

describe('the tree is clean', () => {
  it('has no enforced-tier text colour in any component stylesheet', () => {
    const offenders = collectFiles('packages', ['.css'])
      .flatMap((absolute) => {
        const relative = absolute.slice(REPO_ROOT.length + 1).replaceAll('\\', '/');
        return findFillTierTextViolations(readText(relative), relative);
      })
      .map(formatViolation);

    expect(offenders, offenders.join('\n')).toEqual([]);
  });
});
