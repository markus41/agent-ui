/**
 * Writes THIRD-PARTY-NOTICES.md: the license text of every production
 * dependency the docs site and widgets can bundle. BSD-3-Clause and MIT both
 * require the notice to travel with redistributed copies, and minified site
 * bundles keep only short headers, so the full texts live in one page.
 *
 *   node scripts/third-party-notices.mts           # rewrite the file
 *   node scripts/third-party-notices.mts --check   # fail when it is stale
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

type Entry = { name: string; versions: string[]; paths: string[]; license: string };

const ROOT = join(import.meta.dirname, '..');
const OUTPUT = join(ROOT, 'THIRD-PARTY-NOTICES.md');

function licenseEntries(args: string[]): Entry[] {
  const json = execFileSync('pnpm', ['licenses', 'list', ...args, '--json'], { cwd: ROOT, encoding: 'utf8' });
  return Object.values(JSON.parse(json) as Record<string, Entry[]>).flat();
}

// Peers (effect) are host-owned, so --prod omits them, yet the docs site and
// showcase bundles still ship their code and must carry their notices.
function publishedPeerNames(): Set<string> {
  const dirs = readdirSync(join(ROOT, 'packages'));
  return new Set(dirs.flatMap((dir) => {
    const manifest = JSON.parse(readFileSync(join(ROOT, 'packages', dir, 'package.json'), 'utf8'));
    return Object.keys(manifest.peerDependencies ?? {});
  }));
}

function productionDependencies(): Entry[] {
  const production = licenseEntries(['--prod']);
  const peers = publishedPeerNames();
  const seen = new Set(production.map((entry) => entry.name));
  const bundledPeers = licenseEntries([]).filter((entry) => peers.has(entry.name) && !seen.has(entry.name));
  return [...production, ...bundledPeers].sort((a, b) => a.name.localeCompare(b.name));
}

function licenseText(entry: Entry): string {
  const dir = entry.paths[0];
  if (!dir) throw new Error(`${entry.name}: no install path`);
  const file = readdirSync(dir).find((name) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(name));
  if (file) return readFileSync(join(dir, file), 'utf8').trim();
  // Some packages publish no license file; record what their manifest declares.
  return `No license file is included in this package. Its package.json declares ${entry.license}.`;
}

function render(entries: Entry[]): string {
  const sections = entries.map(
    (entry) => `## ${entry.name} ${entry.versions.join(', ')}\n\nLicense: ${entry.license}\n\n\`\`\`text\n${licenseText(entry)}\n\`\`\`\n`,
  );
  return [
    '# Third-party notices',
    '',
    'Agent UI Kit depends on the packages below. Built widgets and the documentation',
    'site bundle parts of them; their copyright notices and license terms follow.',
    'Regenerate with `node scripts/third-party-notices.mts`.',
    '',
    ...sections,
  ].join('\n');
}

const next = render(productionDependencies());
if (process.argv.includes('--check')) {
  if (readFileSync(OUTPUT, 'utf8') !== next) {
    console.error('THIRD-PARTY-NOTICES.md is stale; run node scripts/third-party-notices.mts');
    process.exit(1);
  }
} else {
  writeFileSync(OUTPUT, next);
}
