import { appendFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { inflateSync } from 'node:zlib';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CHANNELS_BY_COLOR_TYPE = { 0: 1, 2: 3, 4: 2, 6: 4 };

/**
 * Decode the 8-bit, non-interlaced PNGs Playwright writes (and the baselines it
 * records) into { width, height, channels, data }. Anything else throws, so a
 * caller can fall back to "unreadable" rather than mis-report a diff.
 */
export function decodePng(buffer) {
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('not a PNG');
  let offset = 8;
  let header;
  const idat = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    const body = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      header = {
        width: body.readUInt32BE(0),
        height: body.readUInt32BE(4),
        bitDepth: body[8],
        colorType: body[9],
        interlace: body[12],
      };
    } else if (type === 'IDAT') {
      idat.push(body);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  if (!header) throw new Error('PNG has no IHDR');
  const channels = CHANNELS_BY_COLOR_TYPE[header.colorType];
  if (header.bitDepth !== 8 || !channels || header.interlace !== 0) {
    throw new Error('only 8-bit non-interlaced RGB/RGBA/grey PNGs are supported');
  }
  const stride = header.width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  const data = Buffer.alloc(stride * header.height);
  for (let row = 0; row < header.height; row++) {
    const filter = raw[row * (stride + 1)];
    const source = row * (stride + 1) + 1;
    const target = row * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[source + i];
      const a = i >= channels ? data[target + i - channels] : 0;
      const b = row > 0 ? data[target - stride + i] : 0;
      const c = row > 0 && i >= channels ? data[target - stride + i - channels] : 0;
      let value;
      switch (filter) {
        case 0: value = x; break;
        case 1: value = x + a; break;
        case 2: value = x + b; break;
        case 3: value = x + Math.floor((a + b) / 2); break;
        case 4: {
          const p = a + b - c;
          const pa = Math.abs(p - a);
          const pb = Math.abs(p - b);
          const pc = Math.abs(p - c);
          value = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
          break;
        }
        default: throw new Error(`unknown PNG filter ${filter}`);
      }
      data[target + i] = value & 0xff;
    }
  }
  return { width: header.width, height: header.height, channels, data };
}

function ranges(indices) {
  const sorted = [...indices].sort((left, right) => left - right);
  const output = [];
  for (const index of sorted) {
    const last = output.at(-1);
    if (last && index === last[1] + 1) last[1] = index;
    else output.push([index, index]);
  }
  return output.map(([start, end]) => (start === end ? `${start}` : `${start}-${end}`)).join(', ');
}

/**
 * Where two same-sized screenshots differ: the pixel count, the bounding box,
 * and the differing rows and columns as ranges. A visual failure in CI hands
 * over its PNGs only as an artifact; this puts the shape of the change into
 * the log, which is often enough to name the element that moved.
 */
export function describePixelDiff(expected, actual) {
  if (expected.width !== actual.width || expected.height !== actual.height) {
    return `size differs: expected ${expected.width}x${expected.height}, actual ${actual.width}x${actual.height}`;
  }
  if (expected.channels !== actual.channels) return 'channel layout differs';
  const { width, height, channels } = expected;
  const rows = new Set<number>();
  const columns = new Set<number>();
  let count = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * channels;
      let same = true;
      for (let c = 0; c < channels; c++) {
        if (expected.data[offset + c] !== actual.data[offset + c]) { same = false; break; }
      }
      if (same) continue;
      count++;
      rows.add(y);
      columns.add(x);
    }
  }
  if (count === 0) return 'identical';
  const rowList = [...rows];
  const columnList = [...columns];
  const box = `x ${Math.min(...columnList)}-${Math.max(...columnList)}, y ${Math.min(...rowList)}-${Math.max(...rowList)}`;
  return `${count} px differ in ${width}x${height}; box ${box}; rows ${ranges(rows)}; columns ${ranges(columns)}`;
}

function* failedResults(suite) {
  for (const child of suite?.suites ?? []) yield* failedResults(child);
  for (const spec of suite?.specs ?? []) {
    for (const test of spec.tests ?? []) {
      for (const result of test.results ?? []) {
        if (result.status === 'failed' || result.status === 'timedOut') yield { title: spec.title, result };
      }
    }
  }
}

/**
 * The visual container mounts the repo at /work, so attachment paths in the
 * report are container paths; map them back onto this checkout.
 */
function localPath(attachmentPath, root) {
  if (!attachmentPath) return undefined;
  if (existsSync(attachmentPath)) return attachmentPath;
  const remapped = attachmentPath.startsWith('/work/')
    ? join(root, attachmentPath.slice('/work/'.length))
    : isAbsolute(attachmentPath) ? undefined : join(root, attachmentPath);
  return remapped && existsSync(remapped) ? remapped : undefined;
}

export async function describeVisualFailures(report, root = process.cwd()) {
  const lines = [];
  for (const { title, result } of failedResults(report)) {
    const byRole = new Map();
    for (const attachment of result.attachments ?? []) {
      const match = /-(expected|actual)\.png$/u.exec(attachment.path ?? '');
      if (match) byRole.set(match[1], localPath(attachment.path, root));
    }
    const expected = byRole.get('expected');
    const actual = byRole.get('actual');
    if (!expected || !actual) continue;
    let description;
    try {
      description = describePixelDiff(decodePng(await readFile(expected)), decodePng(await readFile(actual)));
    } catch (error) {
      description = `could not compare: ${error instanceof Error ? error.message : String(error)}`;
    }
    lines.push(`- ${title}: ${description} (${relative(root, actual)})`);
  }
  return lines;
}

function count(value) {
  return Number.isFinite(value) ? value : 0;
}

function duration(value) {
  const milliseconds = count(value);
  return milliseconds < 1_000
    ? `${milliseconds}ms`
    : `${(milliseconds / 1_000).toFixed(1)}s`;
}

export function formatPlaywrightSummary(report) {
  const stats = report?.stats ?? {};
  return [
    '### Visual verification',
    '',
    '| Passed | Failed | Flaky | Skipped | Duration |',
    '| ---: | ---: | ---: | ---: | ---: |',
    `| ${count(stats.expected)} | ${count(stats.unexpected)} | ${count(stats.flaky)} | ${count(stats.skipped)} | ${duration(stats.duration)} |`,
    '',
  ].join('\n');
}

export async function writePlaywrightSummary(reportPath, summaryPath, options: { root?: string; log?: (message: string) => void } = {}) {
  let summary;
  try {
    const report = JSON.parse(await readFile(reportPath, 'utf8'));
    summary = formatPlaywrightSummary(report);
    const failures = await describeVisualFailures(report, options.root);
    if (failures.length > 0) {
      const block = ['#### Pixel diffs', '', ...failures, ''].join('\n');
      summary += block;
      // The step summary is not part of the job log; print the same lines
      // there so a failure can be read without downloading the artifact.
      (options.log ?? console.log)(block);
    }
  } catch {
    summary = '### Visual verification\n\nStructured Playwright results were not produced.\n';
  }
  await appendFile(summaryPath, summary, 'utf8');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const reportPath = process.argv[2] ?? 'test-results/visual-results.json';
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) {
    throw new Error('GITHUB_STEP_SUMMARY is required');
  }
  await writePlaywrightSummary(reportPath, summaryPath);
}
