import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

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

/** Identify the checkout and whether its tracked or untracked files differ from HEAD. */
export function readSourceState(cwd: string): SourceState {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  return { commit: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain=v1', '--untracked-files=normal') !== '' };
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
export async function writtenPackPin(
  artifactDir: string,
  packed: readonly PackedTarball[],
  source: SourceState,
  repository: string,
): Promise<PackPin> {
  const entries = await Promise.all(packed.map(async item =>
    digestTarball(item, await readFile(join(artifactDir, item.filename)))));
  return createPackPin(source, repository, entries);
}
