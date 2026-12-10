import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PACK_PIN_SCHEMA, readSourceState, writtenPackPin } from './pack-pin.mts';

test('pins the source commit and hashes the tarball bytes on disk', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'aui-pin-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bytes = Buffer.from('tarball bytes');
  await writeFile(join(dir, 'pkg-1.0.0.tgz'), bytes);
  const pin = await writtenPackPin(
    dir,
    [{ name: '@scope/pkg', version: '1.0.0', filename: 'pkg-1.0.0.tgz' }],
    { commit: 'abc123', dirty: false },
    'https://example.test/repo',
  );
  assert.equal(pin.schema, PACK_PIN_SCHEMA);
  assert.deepEqual(pin.source, { repository: 'https://example.test/repo', commit: 'abc123', dirty: false });
  assert.equal(pin.packages[0]?.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.equal(pin.packages[0]?.bytes, bytes.length);
});

test('marks a checkout with a new untracked input as dirty', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'aui-pin-source-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  execFileSync('git', ['init', '--quiet'], { cwd: dir });
  execFileSync('git', [
    '-c', 'user.name=Pack Pin Test', '-c', 'user.email=pack-pin@example.test', '-c', 'commit.gpgsign=false',
    'commit', '--quiet', '--allow-empty', '-m', 'Fixture commit',
  ], { cwd: dir });

  const source = readSourceState(dir);
  assert.equal(source.dirty, false);
  await writeFile(join(dir, 'package-entry.ts'), 'export {};\n');
  assert.deepEqual(readSourceState(dir), { commit: source.commit, dirty: true });
});
