import { chromium } from '@playwright/test';
import { join } from 'node:path';

const styles = `
  * { box-sizing: border-box }
  body { margin: 0; background: #edf3f3; color: #102e39; font: 20px system-ui, sans-serif }
  header { padding: 22px 36px; background: #103e4d; color: white; font-weight: 720 }
  main { padding: 24px 36px }
  h1 { margin: 0; font-size: 39px; letter-spacing: -.035em }
  p { margin: 5px 0 22px; color: #405a62 }
  table { width: 100%; border-collapse: collapse; background: white; text-align: start }
  th, td { padding: 14px 12px; border-bottom: 1px solid #cbdada; text-align: start }
  th { font-size: 15px; color: #405a62 }
  .status { border-radius: 20px; padding: 4px 10px; background: #e5eeef; font-size: 17px; font-weight: 670; white-space: nowrap }
  .ready { color: #205248; background: #dcf3e5 }
  .hold { color: #6b4111; background: #ffe6b8 }
  .warning { border: 1px solid #bc851e; background: #fff0cb; border-radius: 8px; padding: 14px 18px; margin-bottom: 17px }
  .warning p { color: #6b4111; margin: 4px 0 0 }
  dl { display: grid; grid-template-columns: 1fr 1fr; background: white; margin: 0; padding: 14px 18px; gap: 8px }
  dt { color: #405a62; font-size: 15px }
  dd { margin: 0; font-weight: 670 }
  .dispatch-note { margin-top: 26px }
  @media (max-width: 600px) { .note { display: none } th, td { padding-inline: 8px } }
`;

function board(after, omitSummary = false) {
  const ready = after ? '<span class="status ready">Ready</span>' : '<span class="status">Review</span>';
  const held = after ? '<span class="status hold">On hold</span>' : '<span class="status">Review</span>';
  return `<h1>Morning departures</h1><p>Thursday, 3 December · 3 scheduled routes</p>
    <table><thead><tr><th>Departure</th><th>Dock</th><th>Status</th><th class="note">Dispatch note</th></tr></thead>
    <tbody><tr><td>08:30</td><td>West Dock</td><td>${held}</td><td class="note">${after ? 'Tide advisory' : 'See route details'}</td></tr>
    <tr><td>09:10</td><td>North Pier</td><td>${ready}</td><td class="note">Crew checked in</td></tr>
    <tr><td>09:40</td><td>East Landing</td><td>${ready}</td><td class="note">Ramp clear</td></tr></tbody></table>
    ${omitSummary ? '' : `<p class="dispatch-note">${after ? 'West Dock · Tide advisory in effect' : 'Dispatch notes are available in route details.'}</p>`}`;
}

function departure(after) {
  const warning = '<div class="warning"><strong>Tide advisory</strong><p>Departure on hold · Next check at 08:45</p></div>';
  return `<h1>West Dock · 08:30</h1><p>Thursday, 3 December · Route H03</p>
    ${after ? warning : ''}
    <dl><div><dt>Vessel</dt><dd>Morrow</dd></div><div><dt>Boarding</dt><dd>Gate 2</dd></div></dl>
    ${after ? '' : '<p class="dispatch-note"><strong>Dispatch notes</strong><br>Departure on hold due to tide advisory.</p>'}`;
}

const browser = await chromium.launch({ args: ['--no-sandbox'] });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const [name, width, contents] of [
    ['route-board-before', 800, board(false)],
    ['route-board-after', 800, board(true)],
    ['route-board-compact', 560, board(true, true)],
    ['departure-detail-before', 800, departure(false)],
    ['departure-detail-after', 800, departure(true)],
  ]) {
    await page.setViewportSize({ width, height: 500 });
    await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8"><style>${styles}</style>
      <header>Harbor Dispatch</header><main>${contents}</main></html>`);
    await page.screenshot({ path: join(import.meta.dirname, 'captures', `${name}.png`) });
  }
} finally {
  await browser.close();
}
