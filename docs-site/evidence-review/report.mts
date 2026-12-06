import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { esc } from '../lib/html.mts';
import { comparisonEligibility } from '../client/evidence-review/evidence.ts';
import { pairs } from '../client/evidence-review/fixtures.ts';
import { rubric } from '../client/evidence-review/proposal.ts';
import type { Capture, Pair } from '../client/evidence-review/evidence.ts';

export async function buildReports(outdir: string) {
  await Promise.all(pairs.map(async pair => {
    await writeFile(join(outdir, `report-${pair.id}.html`), await report(pair));
  }));
}

async function figure(capture: Capture, side: string) {
  const bytes = await readFile(join(import.meta.dirname, 'captures', capture.file));
  return `<figure><img src="data:image/png;base64,${bytes.toString('base64')}" alt="" width="${capture.width}" height="${capture.height}">
    <figcaption><strong>${side}</strong><p>${esc(capture.caption)}</p>
      <dl><dt>Source</dt><dd>${esc(capture.source)}</dd><dt>Frame</dt><dd>${esc(capture.frame)}</dd>
        <dt>Revision</dt><dd><code>${esc(capture.revision)}</code></dd>
        <dt>Capture</dt><dd>${capture.width} × ${capture.height} · ${esc(capture.settings)}</dd>
        <dt>Provenance</dt><dd>${esc(capture.freshness)} · ${esc(capture.capturedAt)}</dd></dl>
    </figcaption></figure>`;
}

async function report(pair: Pair) {
  const eligibility = comparisonEligibility(pair);
  const matched = eligibility.kind === 'matched';
  const captures = matched ? await Promise.all([figure(eligibility.before, 'Before'), figure(eligibility.after, 'After')]) : [];
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(pair.title)} comparison report</title>
<style>
  * { box-sizing: border-box }
  body { font-family: system-ui, sans-serif; font-size: 1rem; line-height: 1.5; margin: auto; max-inline-size: 72rem; padding: 1rem }
  h1, h2 { line-height: 1.2 }
  h1 { font-size: 2rem }
  h2 { font-size: 1.375rem }
  main { max-inline-size: 100% }
  .pairs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem }
  figure, dd { margin: 0 }
  figcaption { margin-block-start: .5rem; overflow-wrap: anywhere }
  img { display: block; inline-size: 100%; block-size: auto }
  p { max-inline-size: 70ch }
  dt { font-weight: 600 }
  li { margin-block: .5rem }
  @media (max-width: 34rem) { .pairs { grid-template-columns: minmax(0, 1fr) } }
  @media print { .pairs { grid-template-columns: repeat(2, minmax(0, 1fr)); break-inside: avoid } }
</style></head><body><main>
  <h1>${esc(pair.title)} comparison report</h1>
  <p>Fictional Harbor Dispatch review · ${matched ? 'Matched captures' : 'Comparison unavailable'}</p>
  ${matched ? `<div class="pairs">${captures.join('')}</div>` : `<p><strong>${esc(eligibility.reason)}</strong></p>`}
  <h2>Observed result</h2><p>${esc(pair.observation)}</p>
  <h2>Evidence verdict</h2>
  <p>2 of 4 checks verified across the two desktop comparisons.</p>
  <ul>${rubric.map(row => `<li><strong>${esc(row.criterion)} (${esc(row.result)})</strong> · ${esc(row.observed)}</li>`).join('')}</ul>
</main></body></html>`;
}
