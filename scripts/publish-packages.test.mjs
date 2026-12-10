import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PACKAGES, PACKAGE_VERSION, tarballName } from './package-config.mts';

const tarballs = PACKAGES.map(({ name }) => tarballName(name));
const integrity = (bytes) => 'sha512-' + createHash('sha512').update(bytes).digest('base64');
const existing = (bytes) => ({ versions: { [PACKAGE_VERSION]: { dist: { integrity: integrity(bytes) } } } });
const fresh = { versions: {} };

async function runPublisher(t, { lastResponse = fresh, status = 200, symlinkTarball = false } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'agent-ui-publish-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const scripts = join(root, 'scripts');
  const artifacts = join(root, 'artifacts', 'packages');
  await mkdir(scripts);
  await mkdir(artifacts, { recursive: true });
  for (const file of ['publish-packages.mjs', 'package-config.mts', 'run-cli.mts']) {
    await cp(new URL(file, import.meta.url), join(scripts, file));
  }
  for (const file of tarballs) await writeFile(join(artifacts, file), file);
  if (symlinkTarball) {
    const last = tarballs.at(-1);
    const outside = join(root, last);
    await writeFile(outside, last);
    await rm(join(artifacts, last));
    await symlink(outside, join(artifacts, last));
  }

  const responses = PACKAGES.map((pkg, index) => [pkg.name, { body: index === 0 ? existing(tarballs[0]) : fresh, status: 200 }]);
  responses.at(-1)[1] = { body: lastResponse, status };
  const preload = `
    import { createRequire, syncBuiltinESMExports } from 'node:module';
    import { basename } from 'node:path';
    const responses = new Map(${JSON.stringify(responses)});
    const require = createRequire(process.cwd() + '/package.json');
    require('node:child_process').spawnSync = (_command, args) => {
      if (args[0] !== 'publish') throw Error('Unexpected CLI call');
      process.stdout.write('publish ' + basename(args[1]) + '\\n');
      return { status: 0 };
    };
    syncBuiltinESMExports();
    globalThis.fetch = async (url) => {
      const response = responses.get(decodeURIComponent(new URL(url).pathname.slice(1)));
      return Response.json(response.body, { status: response.status });
    };
  `;
  const preloadPath = join(root, 'preload.mjs');
  await writeFile(preloadPath, preload);
  const result = spawnSync(process.execPath, ['--import', preloadPath, join(scripts, 'publish-packages.mjs')], {
    cwd: root, encoding: 'utf8', timeout: 5_000,
  });
  if (result.error) throw result.error;
  return { ...result, published: result.stdout.split('\n').filter(line => line.startsWith('publish ')) };
}

test('a retry skips matching bytes and publishes dependencies first', async (t) => {
  const result = await runPublisher(t);
  assert.equal(result.status, 0, result.stderr);
  const expected = ['mcp-apps', 'core', 'ag-ui', 'a2ui'].map(
    suffix => 'publish ' + tarballName('@ahling_dev/agent-ui-' + suffix),
  );
  assert.deepEqual(result.published, expected);
});

for (const [name, options, expected] of [
  ['a missing package', { status: 404 }, /needs its first npm release/],
  ['a registry error', { status: 503 }, /returned HTTP 503/],
  ['different bytes for an existing version', { lastResponse: existing('different') }, /already exists with different bytes/],
  ['a malformed registry response', { lastResponse: { versions: [] } }, /Invalid versions from npm/],
  ['a malformed published entry', { lastResponse: { versions: { [PACKAGE_VERSION]: { dist: {} } } } }, /Invalid integrity from npm/],
  ['a tarball symlink outside the artifacts directory', { symlinkTarball: true }, /Tarball escapes the artifacts directory/],
]) {
  test(`preflight rejects ${name} before any publish`, async (t) => {
    const result = await runPublisher(t, options);
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, expected);
    assert.deepEqual(result.published, []);
  });
}
