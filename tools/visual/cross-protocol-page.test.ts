import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCrossProtocolPage } from './cross-protocol-page.js';

const repoRoot = join(import.meta.dirname, '../..');
const INTEROP_HOST_IDS = ['installer', 'claude-desktop', 'openai'] as const;

function fixtureStyleVariables(id: string): Readonly<Record<string, string>> {
  const fixture = JSON.parse(
    readFileSync(join(repoRoot, `fixtures/mcp-apps/${id}-host-context.json`), 'utf8'),
  ) as {
    readonly initializeResult: {
      readonly result: {
        readonly hostContext?: { readonly styles?: { readonly variables?: Record<string, string> } };
      };
    };
  };
  return fixture.initializeResult.result.hostContext?.styles?.variables ?? {};
}

describe('cross-protocol page interop fixtures', () => {
  it('renders one MCP Apps panel per interop fixture, carrying that fixture\'s own style variables', async () => {
    const html = await buildCrossProtocolPage();
    expect(html.startsWith('<!doctype html>')).toBe(true);

    for (const id of INTEROP_HOST_IDS) {
      // One panel per fixture, scoped to the MCP Apps adapter's selector.
      expect(html).toMatch(
        new RegExp(`<article data-host="mcp-apps" data-interop-host="${id}">`),
      );
      // Exactly this fixture's own hostContext.styles.variables, verbatim,
      // inside a CSS rule scoped to that fixture's panel -- not a shared or
      // synthetic set, and not another fixture's values leaking in.
      const variables = fixtureStyleVariables(id);
      expect(Object.keys(variables).length).toBeGreaterThan(0);
      const ruleStart = html.indexOf(`[data-interop-host="${id}"] {`);
      expect(ruleStart, `${id} panel is missing its variable rule`).toBeGreaterThan(-1);
      const ruleEnd = html.indexOf('}', ruleStart);
      const rule = html.slice(ruleStart, ruleEnd);
      for (const [name, value] of Object.entries(variables)) {
        expect(rule).toContain(`${name}: ${value};`);
      }
    }

    // The same widget renders in every panel, so the panels are a genuine
    // cross-host comparison of one component rather than three different
    // ones. Scoped to the interop section: the bundled scenario script also
    // contains the tag name as plain text (its own doc-comment markup), so
    // an unscoped match over-counts.
    const interopSection = html.slice(html.indexOf('<section id="interop">'), html.indexOf('</section>'));
    expect(interopSection.match(/<aui-tool-call-card/g)).toHaveLength(INTEROP_HOST_IDS.length);
  });

  it('keeps the interop panels ASCII-safe like the rest of the document', async () => {
    const html = await buildCrossProtocolPage();
    const interopStart = html.indexOf('<section id="interop">');
    const interopEnd = html.indexOf('</section>', interopStart) + '</section>'.length;
    const interopHtml = html.slice(interopStart, interopEnd);
    expect([...interopHtml].every((ch) => ch.charCodeAt(0) < 128)).toBe(true);
  });
});
