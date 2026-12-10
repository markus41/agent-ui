import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { Effect, FileSystem, type Scope } from 'effect';
import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem';
import { PACK_PIN_SCHEMA, readSourceState, writtenPackPin } from './pack-pin.mts';

const tempDirectory = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const dir = yield* fs.makeTempDirectoryScoped({ prefix: 'aui-pin-' });
  return { fs, dir };
});

function runFixture<E>(effect: Effect.Effect<void, E, FileSystem.FileSystem | Scope.Scope>) {
  return Effect.runPromise(effect.pipe(Effect.scoped, Effect.provide(NodeFileSystem.layer)));
}

await test('pins the source commit and hashes the tarball bytes on disk', () => runFixture(Effect.gen(function* () {
  const { fs, dir } = yield* tempDirectory;
  const bytes = Buffer.from('tarball bytes');
  yield* fs.writeFile(join(dir, 'pkg-1.0.0.tgz'), bytes);
  const pin = yield* writtenPackPin(
    fs,
    dir,
    [{ name: '@scope/pkg', version: '1.0.0', filename: 'pkg-1.0.0.tgz' }],
    { commit: 'abc123', dirty: false },
    'https://example.test/repo',
  );
  assert.equal(pin.schema, PACK_PIN_SCHEMA);
  assert.deepEqual(pin.source, { repository: 'https://example.test/repo', commit: 'abc123', dirty: false });
  assert.equal(pin.packages[0]?.sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.equal(pin.packages[0]?.bytes, bytes.length);
})));

await test('counts untracked and ignored sources while allowing generated output', () => runFixture(Effect.gen(function* () {
  const { fs, dir } = yield* tempDirectory;
  execFileSync('git', ['init', '--quiet'], { cwd: dir });
  yield* fs.writeFileString(join(dir, '.gitignore'), 'dist/\n');
  execFileSync('git', ['add', '.gitignore'], { cwd: dir });
  execFileSync('git', [
    '-c', 'user.name=Pack Pin Test', '-c', 'user.email=pack-pin@example.test', '-c', 'commit.gpgsign=false',
    'commit', '--quiet', '-m', 'Fixture commit',
  ], { cwd: dir });

  const dist = join(dir, 'packages/mcp-apps/dist');
  yield* fs.makeDirectory(dist, { recursive: true });
  yield* fs.writeFileString(join(dist, 'index.js'), 'export {};\n');
  const source = readSourceState(dir);
  assert.equal(source.dirty, false);

  for (const input of ['package-entry.ts', 'packages/mcp-apps/src/dist/entry.ts', 'docs/dist/guide.md']) {
    const path = join(dir, input);
    yield* fs.makeDirectory(dirname(path), { recursive: true });
    yield* fs.writeFileString(path, 'build input\n');
    assert.deepEqual(readSourceState(dir), { commit: source.commit, dirty: true }, input);
    yield* fs.remove(path);
  }
})));

await test('rejects an npm filename outside the pack directory', () => runFixture(Effect.gen(function* () {
  const { fs, dir } = yield* tempDirectory;
  const error = yield* writtenPackPin(
    fs,
    dir,
    [{ name: '@scope/pkg', version: '1.0.0', filename: '../pkg-1.0.0.tgz' }],
    { commit: 'abc123', dirty: false },
    'https://example.test/repo',
  ).pipe(Effect.flip);
  assert.match(error.message, /invalid tarball filename/u);
})));
