import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { crc32, deflateSync } from 'node:zlib';
import {
  decodePng,
  describePixelDiff,
  formatPlaywrightSummary,
  writePlaywrightSummary,
} from './summarize-playwright.mts';

/** Minimal RGBA PNG encoder for fixtures: one filter byte per row, filter 0. */
function encodePng(width, height, paint) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = y % 2 === 0 ? 0 : 1; // exercise None and Sub filters
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = paint(x, y);
      const offset = y * (stride + 1) + 1 + x * 4;
      const previous = x > 0 ? paint(x - 1, y) : [0, 0, 0, 0];
      const pixel = y % 2 === 0 ? [r, g, b, a] : [r - previous[0], g - previous[1], b - previous[2], a - previous[3]];
      pixel.forEach((value, channel) => { raw[offset + channel] = value & 0xff; });
    }
  }
  const chunk = (type, body) => {
    const typeBytes = Buffer.from(type, 'latin1');
    const length = Buffer.alloc(4); length.writeUInt32BE(body.length);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([typeBytes, body])) >>> 0);
    return Buffer.concat([length, typeBytes, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const solid = (x, y) => [10, 20, 30, 255];
const shifted = (x, y) => (y >= 4 && y <= 5 && x >= 2 && x <= 7 ? [200, 20, 30, 255] : solid(x, y));

test('decodes the 8-bit RGBA PNGs the visual suite writes, through the None and Sub filters', () => {
  const image = decodePng(encodePng(6, 3, (x, y) => [x * 10, y * 40, 7, 255]));
  assert.equal(image.width, 6);
  assert.equal(image.height, 3);
  assert.equal(image.channels, 4);
  assert.deepEqual([...image.data.subarray((1 * 6 + 5) * 4, (1 * 6 + 5) * 4 + 4)], [50, 40, 7, 255]);
});

test('describes where two screenshots differ as a count, a box and row/column ranges', () => {
  const expected = decodePng(encodePng(10, 8, solid));
  const actual = decodePng(encodePng(10, 8, shifted));
  assert.equal(describePixelDiff(expected, expected), 'identical');
  assert.equal(
    describePixelDiff(expected, actual),
    '12 px differ in 10x8; box x 2-7, y 4-5; rows 4-5; columns 2-7',
  );
  assert.equal(
    describePixelDiff(expected, decodePng(encodePng(4, 8, solid))),
    'size differs: expected 10x8, actual 4x8',
  );
});

test('prints and records a pixel diff for each failed visual cell, remapping container paths', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'playwright-summary-'));
  try {
    await writeFile(join(directory, 'cell-expected.png'), encodePng(10, 8, solid));
    await writeFile(join(directory, 'cell-actual.png'), encodePng(10, 8, shifted));
    const report = {
      stats: { expected: 1, unexpected: 1, flaky: 0, skipped: 0, duration: 10 },
      suites: [{ specs: [{ title: 'Cell error matches its baseline', tests: [{ results: [{
        status: 'failed',
        attachments: [
          { name: 'cell-expected', path: '/work/cell-expected.png' },
          { name: 'cell-actual', path: '/work/cell-actual.png' },
        ],
      }] }] }] }],
    };
    await writeFile(join(directory, 'report.json'), JSON.stringify(report), 'utf8');
    const summary = join(directory, 'summary.md');
    await writeFile(summary, '', 'utf8');
    const logged = [];
    await writePlaywrightSummary(join(directory, 'report.json'), summary, {
      root: directory,
      log: (line) => logged.push(line),
    });
    const expectedLine =
      '- Cell error matches its baseline: 12 px differ in 10x8; box x 2-7, y 4-5; rows 4-5; columns 2-7 (cell-actual.png)';
    assert.ok((await readFile(summary, 'utf8')).includes(expectedLine));
    assert.ok(logged.join('\n').includes(expectedLine));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('formats structured Playwright counts for the step summary', () => {
  assert.equal(
    formatPlaywrightSummary({
      stats: { expected: 12, unexpected: 1, flaky: 2, skipped: 3, duration: 1_250 },
    }),
    [
      '### Visual verification',
      '',
      '| Passed | Failed | Flaky | Skipped | Duration |',
      '| ---: | ---: | ---: | ---: | ---: |',
      '| 12 | 1 | 2 | 3 | 1.3s |',
      '',
    ].join('\n'),
  );
});

test('records an unavailable result when the visual container produced no report', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'playwright-summary-'));
  try {
    const report = join(directory, 'missing.json');
    const summary = join(directory, 'summary.md');
    await writeFile(summary, 'existing\n', 'utf8');
    await writePlaywrightSummary(report, summary);
    assert.equal(
      await readFile(summary, 'utf8'),
      'existing\n### Visual verification\n\nStructured Playwright results were not produced.\n',
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
