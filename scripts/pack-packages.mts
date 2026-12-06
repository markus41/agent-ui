import { Effect, FileSystem, Schema } from 'effect';
import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem';
import * as NodeRuntime from '@effect/platform-node-shared/NodeRuntime';
import { join } from 'node:path';
import { PACKAGES, REPO_ROOT } from './package-config.mts';
import { spawnCliSync } from './run-cli.mts';

const dryRun = process.argv.includes('--dry-run');
const artifactDir = join(REPO_ROOT, 'artifacts', 'packages');
const PackResult = Schema.StructWithRest(Schema.Struct({
  name: Schema.String,
  version: Schema.String,
  entryCount: Schema.Number,
  size: Schema.Number,
}), [Schema.Record(Schema.String, Schema.Unknown)]);
const readPackResults = Schema.decodeUnknownSync(Schema.Array(PackResult));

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
    const payload: unknown = JSON.parse(result.stdout);
    const [packed] = readPackResults(payload);
    if (!packed || packed.name !== pkg.name) {
      throw new Error(`npm pack returned the wrong package for ${pkg.name}`);
    }
    process.stdout.write(
      `${dryRun ? 'DRY-RUN' : 'PACKED'} ${packed.name}@${packed.version}: ` +
      `${packed.entryCount} files, ${packed.size} bytes\n`,
    );
    return Array.isArray(payload) ? payload[0] : packed;
  });
}

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  if (!dryRun) {
    yield* fs.remove(artifactDir, { recursive: true, force: true });
    yield* fs.makeDirectory(artifactDir, { recursive: true });
  }
  const results = yield* Effect.forEach(PACKAGES, pack);
  if (!dryRun) yield* fs.writeFileString(join(artifactDir, 'pack-manifest.json'), `${JSON.stringify(results, null, 2)}\n`);
});

NodeRuntime.runMain(program.pipe(Effect.provide(NodeFileSystem.layer)));
