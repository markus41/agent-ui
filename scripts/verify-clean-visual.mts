import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { PACKAGES, REPO_ROOT } from './package-config.mts';

for (const pkg of PACKAGES) {
  await rm(join(REPO_ROOT, pkg.directory, 'dist'), { recursive: true, force: true });
}

const build = spawnSync(process.execPath, ['./scripts/build-packages.mts'], {
  cwd: REPO_ROOT,
  stdio: 'inherit',
});
if (build.error) throw build.error;
assert.equal(build.status, 0, `clean package build exited ${build.status}`);

const { buildPage } = await import('../tools/visual/page.js');
const html = await buildPage();
assert.ok(html.startsWith('<!doctype html>'));
assert.ok(html.includes('aui-stat-tile'));
console.log('CLEAN-DIST-VISUAL-READY');
