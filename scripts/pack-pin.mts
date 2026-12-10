import { Effect, type FileSystem } from 'effect';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { PACKAGES } from './package-config.mts';

export const PACK_PIN_FILE = 'vendor-pin.json';
export const PACK_PIN_SCHEMA = 'agent-ui/vendor-pin@1';

export type PackedTarball = { readonly name: string; readonly version: string; readonly filename: string };

export type SourceState = { readonly commit: string; readonly dirty: boolean };

export type PackPinEntry = PackedTarball & { readonly sha256: string; readonly integrity: string; readonly bytes: number };

export type PackPin = {
  readonly schema: typeof PACK_PIN_SCHEMA;
  readonly source: SourceState & { readonly repository: string };
  readonly packages: readonly PackPinEntry[];
};

const generatedPaths = new Set([
  'node_modules/', 'artifacts/', '_site/', 'docs-site/dist/', 'docs-site/dist-program/',
  'tools/dojo/dist/', 'test-results/', 'playwright-report/',
  ...[...PACKAGES.map(({ directory }) => directory), 'tools'].flatMap(directory => [
    `${directory}/dist/`, `${directory}/node_modules/`, `${directory}/tsconfig.tsbuildinfo`,
  ]),
]);

/** Include ignored source inputs. Exempt only known generated and installed paths. */
export function readSourceState(cwd: string): SourceState {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' });
  const status = git('status', '--porcelain=v1', '--untracked-files=normal', '--ignored=matching', '-z');
  const dirty = status.split('\0').some(entry => entry !== '' && !isGeneratedEntry(entry));
  return { commit: git('rev-parse', 'HEAD').trim(), dirty };
}

function isGeneratedEntry(entry: string): boolean {
  return entry.startsWith('!! ') && generatedPaths.has(entry.slice(3));
}

export function digestTarball(packed: PackedTarball, bytes: Uint8Array): PackPinEntry {
  return {
    name: packed.name,
    version: packed.version,
    filename: packed.filename,
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}`,
  };
}

export function createPackPin(source: SourceState, repository: string, entries: readonly PackPinEntry[]): PackPin {
  return { schema: PACK_PIN_SCHEMA, source: { repository, ...source }, packages: entries };
}

/** Hashes the tarballs already on disk, so the pin describes the bytes a consumer will vendor. */
export function writtenPackPin(
  fs: FileSystem.FileSystem,
  artifactDir: string,
  packed: readonly PackedTarball[],
  source: SourceState,
  repository: string,
) {
  return Effect.gen(function* () {
    const entries = yield* Effect.forEach(packed, item => {
      if (!/^[A-Za-z0-9][A-Za-z0-9._+-]*\.tgz$/u.test(item.filename)) {
        return Effect.fail(new Error('npm pack returned an invalid tarball filename.'));
      }
      return fs.readFile(join(artifactDir, item.filename)).pipe(Effect.map(bytes => digestTarball(item, bytes)));
    });
    return createPackPin(source, repository, entries);
  });
}
