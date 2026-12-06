import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { reviewCollections } from '../../examples/mcp-workspace/storyboard-views.mjs';

const width = 800;
const height = 500;
const browser = await chromium.launch();
const base = `
*{box-sizing:border-box}body{margin:0;font:20px system-ui,sans-serif;background:#f1f4f5;color:#122330}
header{padding:16px 28px;background:#203743;color:#fff;font-weight:720;letter-spacing:.01em}
main{padding:26px 28px}h1{font-size:34px;margin:0 0 12px}p{margin:0}
.desktop{display:grid;grid-template-columns:165px minmax(0,1fr);gap:26px}.rail{border-inline-end:1px solid #c7d1d4;min-height:335px;padding-inline-end:14px}
.rail strong,.rail p{display:block;padding:10px 12px}.rail strong{background:#dfe9ed;border-radius:6px}
.panel{border:1px solid #c9d4d7;border-radius:10px;background:#fff;padding:20px}
.row{border-bottom:1px solid #d6dfe1;padding:16px 0;display:flex;justify-content:space-between;align-items:center;gap:8px}
.row:last-child{border-bottom:0}.muted{color:#4e626a;font-size:16px}.state{font-size:16px;border-radius:6px;background:#ffedbb;color:#5a3714;padding:6px 10px;font-weight:700}
.destination{display:grid;gap:6px;padding:10px 0 16px}.button{display:inline-block;background:#204c61;color:#fff;padding:8px 13px;border-radius:6px;margin-top:12px}
body.trail{background:#101c1e;color:#faf9e8}body.trail header{background:#142427;color:#f1f9e9}.trail main{padding:22px 30px}
.map{height:275px;position:relative;border:1px solid #486459;border-radius:10px;background:#26463b;overflow:hidden}
.water{position:absolute;width:125px;height:450px;left:375px;top:-85px;background:#31566a;border:10px solid #406b7d;transform:rotate(26deg)}
.bank{position:absolute;width:620px;height:16px;top:153px;left:55px;background:#b69d6f;transform:rotate(-17deg);border-radius:10px}
.bridge{position:absolute;width:145px;height:38px;left:330px;top:127px;background:#e6ce98;border:5px solid #91754b;transform:rotate(-17deg)}
.marker{position:absolute;left:380px;top:55px;padding:8px 12px;border-radius:6px;background:#fff5d9;color:#302214;font-weight:700;font-size:17px}
.lantern{position:absolute;width:18px;height:18px;background:#ffe093;border:3px solid #6e4c22;border-radius:50%}.one{left:148px;top:197px}.two{left:556px;top:101px}
.objective{font-size:19px;margin:8px 0 14px;color:#f2edcf;min-height:28px}
`;

function nativeFrame(id, after) {
  const list = id === 'notes-list';
  return `<header>Field Notes</header><main class="desktop">
    <aside class="rail"><strong>Review notes</strong><p>Archive</p></aside>
    <section><h1>${list ? 'Review notes' : 'West Dock inventory'}</h1>
    <div class="panel">${list
      ? `<div class="row"><span>West Dock inventory</span>${after ? '<span class="state">Draft</span>' : ''}</div>
        <div class="row"><span>North gate inspection</span><span class="muted">Filed</span></div>
        <div class="row"><span>Receiving log</span><span class="muted">Filed</span></div>`
      : `<p>Inspect spare markers at the east gate before the morning handoff.</p>
        <div class="row"><div class="destination">${after ? '<span class="muted">Destination</span><strong>Local review folder</strong>' : '<span class="muted">Ready to export</span>'}</div></div>
        <span class="button">Export note</span>`}</div></section></main>`;
}

function trailFrame(id, after) {
  const waypoint = id === 'trail-waypoint';
  const objective = waypoint ? 'Find the trail crossing' : after ? 'Light 2 more lanterns along the trail' : '3 / 5';
  const marker = waypoint && after ? 'Willow Bridge · 18 m' : 'Waypoint';
  return `<header>Lantern trail</header><main><h1>${waypoint ? 'Mossbank trail' : 'Trail objective'}</h1>
    <p class="objective">${objective}</p>
    <div class="map"><div class="water"></div><div class="bank"></div><div class="bridge"></div>
      <div class="lantern one"></div><div class="lantern two"></div><span class="marker">${marker}</span>
    </div></main>`;
}

try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: 'light' });
  const manifest = {};
  for (const collection of reviewCollections.filter(item => item.id !== 'browser')) {
    const native = collection.id === 'native-app';
    for (const step of collection.steps) {
      for (const side of ['before', 'after']) {
        const frame = (native ? nativeFrame : trailFrame)(step.id, side === 'after');
        const document = `<!doctype html><html lang="en"><meta charset="utf-8"><style>${base}</style><body class="${native ? 'native' : 'trail'}">${frame}</body></html>`;
        await page.setContent(document);
        await page.evaluate(() => document.fonts.ready);
        const file = `prototype-${step.id}-${side}.png`;
        const bytes = await page.screenshot({ path: join(import.meta.dirname, 'captures', file) });
        manifest[file] = createHash('sha256').update(bytes).digest('hex');
      }
    }
  }
  await writeFile(join(import.meta.dirname, 'storyboard-pins.json'), JSON.stringify({
    capturedAt: new Date().toISOString(), width, height, digests: manifest,
  }, null, 2) + '\n');
} finally {
  await browser.close();
}
