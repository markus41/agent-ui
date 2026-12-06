import { existsSync } from 'node:fs';
import { spawnSync, type SpawnSyncOptions, type SpawnSyncOptionsWithStringEncoding, type SpawnSyncReturns } from 'node:child_process';
import { basename, delimiter, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI_ENTRYPOINTS = {
  npm: ['bin', 'npm-cli.js'],
  pnpm: ['bin', 'pnpm.cjs'],
};
type Manager = keyof typeof CLI_ENTRYPOINTS;
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function matchesManager(entrypoint: string, manager: Manager) {
  const normalized = entrypoint.replaceAll('\\', '/').toLowerCase();
  return (
    normalized.includes(`/node_modules/${manager}/`) ||
    basename(normalized) === `${manager}.cjs` ||
    basename(normalized) === `${manager}.js`
  );
}

/**
 * Resolve the JavaScript behind a package-manager shim. Running that file
 * through the already-pinned process.execPath avoids Node 24.18's Windows
 * EINVAL for direct .cmd spawning and prevents any shim from silently
 * selecting another Node installation.
 */
export function resolveCliEntrypoint(manager: Manager, env = process.env) {
  const relative = CLI_ENTRYPOINTS[manager];
  if (!relative) throw new Error(`Unsupported package CLI: ${manager}`);

  const localEntrypoint = resolve(REPO_ROOT, 'node_modules', manager, ...relative);
  if (existsSync(localEntrypoint)) return localEntrypoint;

  const inheritedEntrypoint = env.npm_execpath;
  if (
    inheritedEntrypoint &&
    existsSync(inheritedEntrypoint) &&
    matchesManager(inheritedEntrypoint, manager)
  ) {
    return resolve(inheritedEntrypoint);
  }

  for (const pathEntry of (env.PATH ?? '').split(delimiter).filter(Boolean)) {
    const candidate = basename(pathEntry).toLowerCase() === '.bin'
      ? resolve(dirname(pathEntry), manager, ...relative)
      : resolve(pathEntry, 'node_modules', manager, ...relative);
    if (existsSync(candidate)) return candidate;
  }

  return undefined;
}

/** Spawn npm or pnpm synchronously without ever executing a .cmd file itself. */
export function spawnCliSync(manager: Manager, args: readonly string[], options: SpawnSyncOptionsWithStringEncoding): SpawnSyncReturns<string>;
export function spawnCliSync(manager: Manager, args: readonly string[], options?: SpawnSyncOptions): SpawnSyncReturns<string | Buffer>;
export function spawnCliSync(manager: Manager, args: readonly string[], options: SpawnSyncOptions = {}) {
  const entrypoint = resolveCliEntrypoint(manager, options.env ?? process.env);
  if (entrypoint) return spawnSync(process.execPath, [entrypoint, ...args], options);

  if (process.platform !== 'win32') return spawnSync(manager, args, options);

  // Corepack shims do not necessarily have a sibling manager package to
  // resolve. cmd.exe is the supported Windows host for .cmd files; invoking
  // the executable directly (rather than shell:true) also avoids DEP0190.
  const commandProcessor = (options.env ?? process.env).ComSpec ?? process.env.ComSpec ?? 'cmd.exe';
  return spawnSync(commandProcessor, ['/d', '/s', '/c', `${manager}.cmd`, ...args], options);
}
