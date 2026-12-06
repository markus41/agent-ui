import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPage, MATRIX, BRAND_STRENGTHS, PREVIEW_ASSETS_DIR, stagePreviewAssets } from './page.js';
import axe from 'axe-core';
import { LAYOUT_RULES, NON_TEXT_CONTRAST_RULE } from './layout-rules.js';
import { DISABLED_AXE_RULES } from '../guards/a11y-harness.js';

describe('visual harness page', () => {
  it('names every axis value it will sweep', () => {
    expect(MATRIX.themes).toEqual(['light', 'dark', 'truedark']);
    expect(MATRIX.brands).toEqual(['inherit-host', 'blend', 'brand-forward']);
    expect(MATRIX.modes).toEqual(['inline', 'fullscreen']);
    expect(MATRIX.states).toEqual(['ready', 'error']);
  });

  it('keeps the brand-strength vocabulary aligned with the swept axis', () => {
    expect(BRAND_STRENGTHS).toEqual(['inherit-host', 'blend', 'brand-forward']);
    expect(MATRIX.brands).toBe(BRAND_STRENGTHS);
  });

  it('runs in the browser exactly the axe rules the jsdom guard disables', () => {
    // The join between the two halves of the a11y gate. `a11y.test.ts`
    // disables these two because happy-dom has no layout;
    // `axe-layout.spec.ts` runs them in a real browser under `runOnly`. Each
    // half looks complete on its own, so nothing but this assertion would
    // notice a rule being disabled over there and never run over here -- a
    // rule silently covered by neither.
    expect([...LAYOUT_RULES]).toEqual([...DISABLED_AXE_RULES]);
  });

  it('records that axe-core still ships no rule for WCAG 1.4.11', () => {
    // MEASURED 2026-09-07 against the pinned axe-core: `axe.run` rejects
    // `non-text-contrast` with "unknown rule". The engine's only contrast
    // rules are the two TEXT rules below; non-text contrast lives in Deque's
    // commercial guided tests, not in the open-source engine.
    //
    // That is why the criterion is enforced by this repo instead -- the token
    // half in tools/guards/non-text-contrast.test.ts, the rendered half in
    // tools/visual/non-text-contrast.spec.ts. This assertion is what makes
    // that a decision with an expiry date rather than a permanent assumption:
    // the release that adds the rule turns this red, and whoever sees it wires
    // the name into LAYOUT_RULES and DISABLED_AXE_RULES together.
    const ruleIds = axe.getRules().map((rule) => rule.ruleId);
    expect(ruleIds.length, 'axe reported no rules at all -- the check is vacuous').toBeGreaterThan(50);
    expect(ruleIds).toContain('color-contrast');
    expect(ruleIds).not.toContain(NON_TEXT_CONTRAST_RULE);
    expect(ruleIds.filter((id) => id.includes('contrast')).sort()).toEqual([
      'color-contrast',
      'color-contrast-enhanced',
    ]);
  });

  it('produces a self-contained document with a doctype', async () => {
    const html = await buildPage();
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).not.toMatch(/<link[^>]+href=/);
    expect(html).toContain('Sample surface content');
  });

  it('escapes to ASCII so a missing charset cannot break it', async () => {
    const html = await buildPage();
    const script = html.slice(html.indexOf('<script'));
    expect([...script].every((ch) => ch.charCodeAt(0) < 128)).toBe(true);
  });

  describe('stagePreviewAssets', () => {
    let destDir: string;

    afterEach(() => {
      if (destDir) rmSync(destDir, { recursive: true, force: true });
    });

    it('copies every file in PREVIEW_ASSETS_DIR next to a built page, byte for byte', () => {
      // The regression #100 was about: Avatar's preview named
      // `./avatar-preview.png` and nothing copied the file next to the
      // rendered page, so the reference 404'd silently. This proves the
      // harness's own copy step actually lands the file where a page's
      // relative `<img src="./avatar-preview.png">` would look for it --
      // not just that PREVIEW_ASSETS_DIR contains the file (preview-assets
      // guard covers that), and not just that some other builder
      // (docs-site/build.mts) copies it too.
      destDir = mkdtempSync(join(tmpdir(), 'visual-page-assets-'));
      stagePreviewAssets(destDir);

      const sourceFiles = readdirSync(PREVIEW_ASSETS_DIR);
      expect(sourceFiles).toContain('avatar-preview.png');

      const stagedFiles = readdirSync(destDir);
      for (const name of sourceFiles) {
        expect(stagedFiles).toContain(name);
      }
    });
  });
});
