import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const output = resolve(process.argv[2] ?? join(repo, '.scratch/task-outcomes'));
const directory = join(output, 'artifact-change-review');
const manifest = JSON.parse(readFileSync(join(output, 'manifest.json'), 'utf8'));
const browser = await chromium.launch({ headless: true });
const observations = [];
try {
  for (const width of [420, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    await page.goto(pathToFileURL(join(directory, 'index.html')).href);
    await page.evaluate(() => window.compositionReady);
    const geometry = await page.evaluate(() => {
      const box = (node) => {
        const bounds = node.getBoundingClientRect();
        return { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom, width: bounds.width, height: bounds.height };
      };
      const diff = document.getElementById('diff');
      const explanation = document.getElementById('explanation');
      const sentinel = document.getElementById('after');
      const panes = [...diff.shadowRoot.querySelectorAll('pre')].map(box);
      const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      const diffBox = box(diff);
      const explanationBox = box(explanation);
      const sentinelBox = box(sentinel);
      return {
        direction: getComputedStyle(document.getElementById('root')).direction,
        diff: diffBox, explanation: explanationBox, sentinel: sentinelBox, panes,
        bothPanesVisible: panes.length === 2 && panes.every((pane) => pane.width > 0 && pane.height > 0),
        internalOverlap: panes.some((pane) => overlaps(pane, explanationBox) || overlaps(pane, sentinelBox))
          || (panes.length === 2 && overlaps(panes[0], panes[1])),
        contentEscapesDiff: panes.some((pane) => pane.left < diffBox.left - 1 || pane.right > diffBox.right + 1 || pane.bottom > diffBox.bottom + 1),
        documentOverflow: document.documentElement.scrollWidth > innerWidth,
      };
    });
    await page.screenshot({ path: join(directory, `${width}-recipe-fit.png`), fullPage: true });
    observations.push({ width, ...geometry });
    await page.close();
  }
} finally { await browser.close(); }

writeFileSync(join(repo, 'tools/task-outcomes/evidence/recipe-fit.json'), JSON.stringify({
  method: 'Unmodified composition and stylesheet from the current built catalog artifact; no source CSS injection or recipe overrides.',
  sourceCommit: manifest.harnessSourceCommit,
  node: process.version,
  artifactCatalogVersion: manifest.artifactCatalogVersion,
  recipesSha256: manifest.recipesSha256,
  compositionSha256: createHash('sha256').update(readFileSync(join(directory, 'composition.js'))).digest('hex'),
  observations,
}, null, 2) + '\n');
console.log(JSON.stringify(observations));
if (observations.some((row) => !row.bothPanesVisible || row.internalOverlap || row.contentEscapesDiff || row.documentOverflow)) {
  throw new Error('Current artifact comparison layout failed; see recipe-fit.json.');
}
