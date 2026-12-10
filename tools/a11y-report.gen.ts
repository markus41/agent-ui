/**
 * Regenerates tools/guards/a11y-report.json.
 *
 *     pnpm snapshot:a11y
 *
 * It runs the SAME sweep `tools/guards/a11y.test.ts` runs — every catalog
 * entry, every designed state, every prop variant, mounted through the entry's
 * own render function — and records what that sweep covered so the docs site
 * can show it. The gate answers "is it clean"; this artifact answers "clean
 * about what, and as of which commit".
 *
 * It refuses to write on any violation. A report is evidence of a green sweep,
 * so a file that recorded failures would be a way to publish an accessibility
 * status that nothing had to earn.
 *
 * Like `snapshot-catalog.gen.ts` this is a file-write shaped like a test, run
 * under its own Vitest config: `loadRealCatalog()` needs a Vite-powered
 * runtime to resolve the components' `?inline` stylesheet imports, and the
 * config is deliberately unreachable from the default `vitest run` so a gate
 * run can never rewrite the baseline it is supposed to be checked against.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { describe, it } from 'vitest';
import axe from 'axe-core';
import { getCatalog, SURFACE_STATES } from '@ahling_dev/agent-ui-core';
import { loadRealCatalog } from './guards/load-real-components.js';
import { mountEntry, DISABLED_AXE_RULES } from './guards/a11y-harness.js';
import { entryVariants } from './guards/variants.js';
import { REPO_ROOT } from './guards/source-scan.js';
import {
  A11Y_BROWSER_COMMAND,
  A11Y_BROWSER_SPEC,
  A11Y_REPORT_COMMAND,
  A11Y_REPORT_PATH,
  A11Y_REPORT_VERSION,
  type A11yEntryReport,
  type A11yReport,
} from './guards/a11y-report.js';
import { LAYOUT_RULES } from './visual/layout-rules.js';

type Swept = { readonly violations: string[]; readonly ruleIds: Set<string> };

/**
 * One axe run, reported as its violations AND the ids of every rule it
 * actually evaluated.
 *
 * The evaluated set is the union of violations, passes, incomplete and
 * inapplicable — that is, every rule axe considered, whether or not the markup
 * gave it anything to say. Deriving it from a real run rather than from
 * `axe.getRules()` is the point: `getRules()` lists rules axe knows about,
 * this lists rules the harness' configuration let it run, which is the fact
 * the report claims.
 */
async function sweep(element: HTMLElement): Promise<Swept> {
  const results = await axe.run(element, {
    rules: Object.fromEntries(DISABLED_AXE_RULES.map((id) => [id, { enabled: false }])),
    // Node detail for passes and inapplicable results is a great deal of
    // serialisation across thousands of runs, and the ids survive it.
    resultTypes: ['violations'],
  });
  const ruleIds = new Set<string>();
  for (const group of [results.violations, results.passes, results.incomplete, results.inapplicable]) {
    for (const result of group) ruleIds.add(result.id);
  }
  return {
    violations: results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} node(s))`),
    ruleIds,
  };
}

describe('a11y report generator', () => {
  it('writes tools/guards/a11y-report.json', async () => {
    await loadRealCatalog();
    const catalog = getCatalog();
    if (catalog.length === 0) {
      throw new Error(
        'Refusing to write an empty report. loadRealCatalog() registered nothing — that is a ' +
          'bug in the loader, not an empty catalog, and a report over zero entries is evidence ' +
          'of nothing.',
      );
    }

    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' })
      .trim()
      .slice(0, 7);

    const entries: Record<string, A11yEntryReport> = {};
    const failures: string[] = [];
    let sharedRules: string[] | null = null;

    for (const entry of [...catalog].sort((a, b) => a.name.localeCompare(b.name))) {
      const { variants } = entryVariants(entry, { exclude: ['state'] });
      const ruleIds = new Set<string>();
      let surfaces = 0;
      for (const state of SURFACE_STATES) {
        for (const props of variants) {
          const surface = await mountEntry(entry, state, props);
          const result = await sweep(surface.element);
          for (const id of result.ruleIds) ruleIds.add(id);
          for (const violation of result.violations) {
            failures.push(`${entry.name} [${state}] ${JSON.stringify(props)} ${violation}`);
          }
          surface.cleanup();
          surfaces += 1;
        }
      }

      const sorted = [...ruleIds].sort();
      if (sharedRules === null) sharedRules = sorted;
      else if (sharedRules.join('|') !== sorted.join('|')) {
        throw new Error(
          `${entry.name} evaluated a different rule set than the entries before it. The report ` +
            'records one shared rule list because the enabled set is a property of the harness ' +
            'configuration, not of an entry — record per-entry rule ids instead of relaxing this.',
        );
      }

      entries[entry.name] = {
        tagName: entry.tagName,
        states: [...SURFACE_STATES],
        variants: variants.length,
        surfaces,
        rulesEvaluated: sorted.length,
        violations: 0,
      };
    }

    if (failures.length > 0) {
      throw new Error(
        `Refusing to write a report over ${failures.length} axe violation(s). Fix the component, ` +
          `then run ${A11Y_REPORT_COMMAND} again:\n${failures.join('\n')}`,
      );
    }
    if (!sharedRules || sharedRules.length === 0) {
      throw new Error('axe evaluated no rules. A report listing zero rules proves nothing.');
    }

    const report: A11yReport = {
      version: A11Y_REPORT_VERSION,
      commit,
      generator: A11Y_REPORT_COMMAND,
      rules: sharedRules,
      disabledRules: [...DISABLED_AXE_RULES],
      browser: {
        rules: [...LAYOUT_RULES],
        spec: A11Y_BROWSER_SPEC,
        command: A11Y_BROWSER_COMMAND,
      },
      entries,
    };

    writeFileSync(A11Y_REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    console.log(
      `wrote ${A11Y_REPORT_PATH}: ${Object.keys(entries).length} entries, ` +
        `${sharedRules.length} rules, commit ${commit}`,
    );
  }, 900_000);
});
