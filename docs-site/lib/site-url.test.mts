/**
 * Regression coverage for docs-site/lib/site-url.mts (A-P0#1 / B-P0#3): the
 * canonical site URL used to be a literal `markus41.github.io` host baked
 * into two separate constants, so every machine surface and some rendered
 * prose pointed an anonymous crawler or agent at a different domain than
 * whatever was actually serving the page.
 *
 * Standalone by design: run directly with
 *
 *     node docs-site/lib/site-url.test.mts
 *
 * It is deliberately NOT added to package.json's `test:package-cli` list.
 * That script runs every listed file through one `node --test a b c ...`
 * invocation, and docs-site/site.test.mts's own comment notes `node --test`
 * runs files in parallel -- its two tests are sequential *within* that one
 * file specifically to avoid racing on `rm -rf` against docs-site/dist and
 * dist-program. The last two tests below drive the same two builders into
 * those same shared directories, so bundling this file into that parallel
 * batch would reintroduce exactly that race. Whoever owns site.test.mts can
 * fold this in once that file's own build step is a shared fixture the
 * other files are ordered against; until then, run this one on its own.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveSiteUrl, SITE_URL } from './site-url.mts';

const here = dirname(fileURLToPath(import.meta.url));
const docsSite = join(here, '..');
const repoRoot = join(docsSite, '..');
const dist = join(docsSite, 'dist');
const distProgram = join(docsSite, 'dist-program');
const STALE_HOST = 'markus41.github.io';
const SCAN_EXTENSIONS = new Set(['.html', '.md', '.json', '.xml', '.txt']);

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

test('resolveSiteUrl falls back to the local documentation origin with no env set', () => {
  assert.equal(resolveSiteUrl({}), 'http://localhost:4173');
});

test('resolveSiteUrl honors an explicit SITE_URL override above every Vercel signal', () => {
  assert.equal(
    resolveSiteUrl({
      SITE_URL: 'https://example.com/',
      VERCEL_ENV: 'production',
      VERCEL_PROJECT_PRODUCTION_URL: 'docs.example.com',
    }),
    'https://example.com',
    'a trailing slash on the override is trimmed the same as every other resolution path',
  );
});

test('resolveSiteUrl prefers the stable production alias in production, not the per-deployment URL', () => {
  assert.equal(
    resolveSiteUrl({
      VERCEL_ENV: 'production',
      VERCEL_PROJECT_PRODUCTION_URL: 'docs.example.com',
      VERCEL_URL: 'agent-ui-kit-docs-abc123.vercel.app',
    }),
    'https://docs.example.com',
  );
});

test('resolveSiteUrl self-describes a preview deployment by its own URL, not the production alias', () => {
  assert.equal(
    resolveSiteUrl({
      VERCEL_ENV: 'preview',
      VERCEL_URL: 'agent-ui-kit-docs-git-some-branch-markus41.vercel.app',
      VERCEL_PROJECT_PRODUCTION_URL: 'docs.example.com',
    }),
    'https://agent-ui-kit-docs-git-some-branch-markus41.vercel.app',
  );
});

test('the module-level SITE_URL is resolveSiteUrl(process.env) evaluated at import time', () => {
  assert.equal(SITE_URL, resolveSiteUrl(process.env));
});

/*
 * llms-full.txt concatenates every published document verbatim, so a
 * document that cites the old host as a historical fact reaches it too.
 */
const HISTORICAL_EXCEPTIONS = [/[\\/]llms-full\.txt$/];

test('no generated site surface still names the old GitHub Pages host', () => {
  // Precondition matches docs-site/site.test.mts and docs-site/README.md's
  // own "site only, when the packages are already built" note: this assumes
  // packages/core/dist/catalog.json already exists (`pnpm build:packages` or
  // `pnpm docs:build` ran first), so it builds only the two site generators.
  execFileSync(process.execPath, [join(docsSite, 'build.mts')], { cwd: repoRoot, stdio: 'pipe' });
  execFileSync(process.execPath, [join(docsSite, 'program', 'build.mts')], { cwd: repoRoot, stdio: 'pipe' });

  const offenders = [];
  for (const dir of [dist, distProgram]) {
    for (const file of walk(dir)) {
      const dot = file.lastIndexOf('.');
      const ext = dot === -1 ? '' : file.slice(dot);
      if (!SCAN_EXTENSIONS.has(ext)) continue;
      if (HISTORICAL_EXCEPTIONS.some((re) => re.test(file))) continue;
      if (readFileSync(file, 'utf8').includes(STALE_HOST)) offenders.push(file);
    }
  }
  assert.deepEqual(offenders, [], `these generated files still name ${STALE_HOST}: ${offenders.join(', ')}`);
});

test('the machine surfaces the audit named (A-P0#1) resolve to SITE_URL, not the old host', () => {
  const machineSurfaces = [
    join(distProgram, 'llms.txt'),
    join(distProgram, 'sitemap.xml'),
    join(distProgram, 'robots.txt'),
    join(distProgram, 'search-index.json'),
    join(distProgram, 'reference', 'readme.html'),
  ];
  for (const file of machineSurfaces) {
    const text = readFileSync(file, 'utf8');
    assert.ok(!text.includes(STALE_HOST), `${file} must not name the old GitHub Pages host`);
    assert.ok(text.includes(SITE_URL), `${file} should carry the resolved SITE_URL (${SITE_URL})`);
  }
  // catalog/machine/index.json lists files by relative path + hash, not
  // absolute URLs -- it just must not name the old host either.
  const machineIndex = readFileSync(join(dist, 'machine', 'index.json'), 'utf8');
  assert.ok(!machineIndex.includes(STALE_HOST), 'catalog/machine/index.json must not name the old GitHub Pages host');
  // A component's Markdown twin embeds absolute playground/catalogJson/
  // customElements URLs built from the same SITE_URL (docs-site/build.mts).
  const componentMd = readFileSync(join(dist, 'components', 'aui-tool-call-card.md'), 'utf8');
  assert.ok(!componentMd.includes(STALE_HOST), 'a component Markdown twin must not name the old GitHub Pages host');
  assert.ok(componentMd.includes(SITE_URL), 'a component Markdown twin should carry the resolved SITE_URL');
});
