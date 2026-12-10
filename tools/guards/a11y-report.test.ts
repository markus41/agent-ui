// @vitest-environment jsdom
/**
 * The staleness guard over `a11y-report.json`.
 *
 * The committed report is what the docs site publishes as each component's
 * accessibility status, so the one way it can lie is by describing a catalog
 * that no longer exists — an entry added since it was written, an entry
 * removed, a state or a prop variant that changed the sweep's shape, or a rule
 * the harness stopped evaluating. Every expectation below is re-derived from
 * the live catalog and the live harness configuration; nothing here is a
 * hand-written list to fall out of date beside the artifact.
 *
 * jsdom for the same reason the sweep pins it: `entryVariants` renders nothing
 * but `axe.run`'s enabled set is read back from a real run below, and that run
 * must happen in the environment the report claims.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import axe from 'axe-core';
import { getCatalog, SURFACE_STATES } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './load-real-components.js';
import { DISABLED_AXE_RULES } from './a11y-harness.js';
import { entryVariants } from './variants.js';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './source-scan.js';
import { LAYOUT_RULES } from '../visual/layout-rules.js';
import {
  A11Y_BROWSER_SPEC,
  A11Y_REPORT_COMMAND,
  A11Y_REPORT_VERSION,
  checkA11yReport,
  readA11yReport,
  type A11yExpectation,
  type A11yReport,
} from './a11y-report.js';

beforeAll(loadRealCatalog);

/** The rule ids axe actually evaluates under the harness' configuration. */
async function evaluatedRuleIds(): Promise<string[]> {
  const probe = document.createElement('div');
  probe.innerHTML = '<p>probe</p>';
  document.body.append(probe);
  const results = await axe.run(probe, {
    rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
    resultTypes: ['violations'],
  });
  probe.remove();
  const ids = new Set<string>();
  for (const group of [
    results.violations,
    results.passes,
    results.incomplete,
    results.inapplicable,
  ]) {
    for (const result of group) ids.add(result.id);
  }
  return [...ids].sort();
}

async function expectation(): Promise<A11yExpectation> {
  return {
    entries: [...getCatalog()]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((entry) => ({
        name: entry.name,
        tagName: entry.tagName,
        states: [...SURFACE_STATES],
        variants: entryVariants(entry, { exclude: ['state'] }).variants.length,
      })),
    rules: await evaluatedRuleIds(),
    disabledRules: [...DISABLED_AXE_RULES],
    browserRules: [...LAYOUT_RULES],
    browserSpec: A11Y_BROWSER_SPEC,
  };
}

/** A minimal report that satisfies a two-entry expectation, for planting defects into. */
function fixture(): { report: A11yReport; expected: A11yExpectation } {
  const rules = ['image-alt', 'label'];
  const row = (tagName: string) => ({
    tagName,
    states: ['loading', 'ready'],
    variants: 3,
    surfaces: 6,
    rulesEvaluated: rules.length,
    violations: 0,
  });
  return {
    report: {
      version: A11Y_REPORT_VERSION,
      commit: 'abc1234',
      generator: A11Y_REPORT_COMMAND,
      rules,
      disabledRules: ['color-contrast'],
      browser: { rules: ['color-contrast'], spec: A11Y_BROWSER_SPEC, command: 'pnpm visual' },
      entries: { Alpha: row('aui-alpha'), Beta: row('aui-beta') },
    },
    expected: {
      entries: [
        { name: 'Alpha', tagName: 'aui-alpha', states: ['loading', 'ready'], variants: 3 },
        { name: 'Beta', tagName: 'aui-beta', states: ['loading', 'ready'], variants: 3 },
      ],
      rules,
      disabledRules: ['color-contrast'],
      browserRules: ['color-contrast'],
      browserSpec: A11Y_BROWSER_SPEC,
    },
  };
}

describe('a11y report staleness guard', () => {
  it('accepts a report that matches its expectation — the guard can pass', () => {
    const { report, expected } = fixture();
    expect(checkA11yReport(report, expected)).toEqual([]);
  });

  /* --- Red proofs. Each plants one defect against the fixture above and
     asserts the guard reports it. Without these, "the committed report is
     clean" and "the check never fires" look identical. --- */

  it('reports an entry the report has and the catalog does not', () => {
    const { report, expected } = fixture();
    const planted = { ...report, entries: { ...report.entries, Ghost: report.entries.Alpha! } };
    expect(checkA11yReport(planted, expected)).toContain('Ghost is in the report but not in the catalog');
  });

  it('reports an entry the catalog has and the report does not', () => {
    const { report, expected } = fixture();
    const { Beta: _dropped, ...entries } = report.entries;
    expect(checkA11yReport({ ...report, entries }, expected)).toContain(
      'Beta is in the catalog but not in the report',
    );
  });

  it('reports a drifted rule list', () => {
    const { report, expected } = fixture();
    const planted = { ...report, rules: ['image-alt'] };
    expect(checkA11yReport(planted, expected).join('\n')).toContain('rule list drifted');
  });

  it('reports a state the sweep no longer covers', () => {
    const { report, expected } = fixture();
    const planted = {
      ...report,
      entries: { ...report.entries, Alpha: { ...report.entries.Alpha!, states: ['ready'], surfaces: 3 } },
    };
    expect(checkA11yReport(planted, expected).join('\n')).toContain('the designed states are');
  });

  it('reports a changed prop-variant count', () => {
    const { report, expected } = fixture();
    const planted = {
      ...report,
      entries: { ...report.entries, Alpha: { ...report.entries.Alpha!, variants: 9 } },
    };
    expect(checkA11yReport(planted, expected).join('\n')).toContain('prop variant(s)');
  });

  it('reports a renamed tag, a recorded violation, and a bad commit', () => {
    const { report, expected } = fixture();
    const planted = {
      ...report,
      commit: 'HEAD',
      entries: {
        ...report.entries,
        Alpha: { ...report.entries.Alpha!, tagName: 'aui-renamed', violations: 2 },
      },
    };
    const problems = checkA11yReport(planted, expected).join('\n');
    expect(problems).toContain('is not a 7-character short sha');
    expect(problems).toContain('aui-renamed');
    expect(problems).toContain('records 2 violation(s)');
  });

  it('reports a disabled rule the harness no longer disables', () => {
    const { report, expected } = fixture();
    const planted = { ...report, disabledRules: ['color-contrast', 'target-size'] };
    expect(checkA11yReport(planted, expected).join('\n')).toContain('the harness disables');
  });

  /* --- The committed artifact itself. --- */

  it('has a catalog to describe — a report over nothing proves nothing', () => {
    expect(getCatalog().length).toBeGreaterThanOrEqual(5);
  });

  it('covers exactly the catalog\'s entries, states and variants, with the harness\' rules', async () => {
    const report = readA11yReport();
    const problems = checkA11yReport(report, await expectation());
    expect(
      problems,
      `tools/guards/a11y-report.json is stale. Run \`${A11Y_REPORT_COMMAND}\`:\n${problems.join('\n')}`,
    ).toEqual([]);
  }, 60_000);

  it('names a browser spec that exists, so the two-halves claim is checkable', () => {
    const report = readA11yReport();
    expect(existsSync(join(REPO_ROOT, report.browser.spec))).toBe(true);
    expect(report.rules.length).toBeGreaterThan(50);
    for (const disabled of report.disabledRules) expect(report.rules).not.toContain(disabled);
  });
});
