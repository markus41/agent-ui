import { Effect, FileSystem } from 'effect';
import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem';
import * as NodeRuntime from '@effect/platform-node-shared/NodeRuntime';
import { join } from 'node:path';
import { PACKAGES, REPO_ROOT } from './package-config.mts';
import { spawnCliSync } from './run-cli.mts';
import { PACK_PIN_FILE, readNpmPackRow, readSourceState, writtenPackPin } from './pack-pin.mts';

const dryRun = process.argv.includes('--dry-run');
const artifactDir = join(REPO_ROOT, 'artifacts', 'packages');

function pack(pkg: (typeof PACKAGES)[number]) {
  return Effect.try(() => {
    const destination = dryRun ? ['--dry-run'] : ['--pack-destination', artifactDir];
    const args = ['pack', '--json', ...destination, join(REPO_ROOT, pkg.directory)];
    const result = spawnCliSync('npm', args, {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      env: { ...process.env, NO_COLOR: '1' },
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error(`npm ${args.join(' ')} failed:\n${result.stderr || result.stdout}`);
    }

    // Preserve npm's original property order in the generated manifest.
    const resultRow = readNpmPackRow(JSON.parse(result.stdout), pkg.name);
    const { packed } = resultRow;
    process.stdout.write(
      `${dryRun ? 'DRY-RUN' : 'PACKED'} ${packed.name}@${packed.version}: ` +
      `${packed.entryCount} files, ${packed.size} bytes\n`,
    );
    return resultRow;
  });
}

const readSource = Effect.try(() => readSourceState(REPO_ROOT));

const rebuildPackages = Effect.try(() => {
  const result = spawnCliSync('pnpm', ['build:packages'], { cwd: REPO_ROOT, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`pnpm build:packages failed (status ${result.status}, signal ${result.signal})`);
  }
});

const program = Effect.gen(function* () {
  if (dryRun) {
    yield* Effect.forEach(PACKAGES, pack);
    return;
  }

  const fs = yield* FileSystem.FileSystem;
  const before = yield* readSource;
  yield* rebuildPackages;
  yield* fs.remove(artifactDir, { recursive: true, force: true });
  yield* fs.makeDirectory(artifactDir, { recursive: true });
  const results = yield* Effect.forEach(PACKAGES, pack);
  const after = yield* readSource;
  if (before.commit !== after.commit) {
    return yield* Effect.fail(new Error('Git HEAD changed during the package build. Rerun pnpm pack:packages.'));
  }

  const source = { commit: before.commit, dirty: before.dirty || after.dirty };
  const pin = yield* writtenPackPin(artifactDir, results.map(result => result.packed), source);
  const manifest = results.map(result => result.manifestEntry);
  yield* fs.writeFileString(join(artifactDir, 'pack-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  yield* fs.writeFileString(join(artifactDir, PACK_PIN_FILE), `${JSON.stringify(pin, null, 2)}\n`);
  process.stdout.write(`PINNED ${source.commit}${source.dirty ? ' (DIRTY: checkout has uncommitted changes)' : ''} -> ${PACK_PIN_FILE}\n`);
  for (const entry of pin.packages) process.stdout.write(`  ${entry.filename} sha256 ${entry.sha256}\n`);
});

NodeRuntime.runMain(program.pipe(Effect.provide(NodeFileSystem.layer)));
