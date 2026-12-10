import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem';
import { Effect } from 'effect';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { PACKAGES, REPO_ROOT } from './package-config.mts';
import { verifyPackPin } from './pack-pin.mts';
import { spawnCliSync } from './run-cli.mts';

const [previewArg, outputArg, approvalRevision, approvalReference] = process.argv.slice(2);
if (!previewArg || !outputArg || Boolean(approvalRevision) !== Boolean(approvalReference)) {
  throw Error('Usage: pnpm release:readiness <loopback preview URL> <output JSON> [approval revision and reference]');
}
const preview = new URL(previewArg);
if (!['127.0.0.1', 'localhost', '[::1]'].includes(preview.hostname)
  || !['http:', 'https:'].includes(preview.protocol) || preview.username || preview.password
  || preview.pathname !== '/' || preview.search || preview.hash) {
  throw Error('Use the root URL of the local preview, with no credentials, query or fragment.');
}
const source = sourceRevision();
const artifactRoot = join(REPO_ROOT, 'artifacts/packages');
const siteRoot = join(REPO_ROOT, '_site');
const run = (command: string) => {
  const result = spawnCliSync('pnpm', [command], { cwd: REPO_ROOT, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(command + ' failed' + (result.signal ? ' with ' + result.signal : ''));
};

function sourceRevision() {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
  if (git('status', '--porcelain')) throw Error('Commit the exact candidate before collecting release evidence.');
  return git('rev-parse', 'HEAD');
}

async function observe<T>(operation: () => Promise<T>) {
  try {
    return { status: 'verified', evidence: await operation() };
  } catch (cause) {
    process.exitCode = 1;
    return { status: 'failed', detail: cause instanceof Error ? cause.message : String(cause) };
  }
}

async function verifiedTarballs() {
  run('verify:packages');
  const entries = await Effect.runPromise(verifyPackPin(artifactRoot, { commit: source, requireClean: true })
    .pipe(Effect.provide(NodeFileSystem.layer)));
  return entries.map(({ name, version, filename, bytes, integrity, sha256 }) => ({
    name, version, file: filename, bytes, integrity, sha256,
  }));
}

async function publicManifests() {
  return Promise.all(PACKAGES.map(async pkg => {
    const manifest = JSON.parse(await readFile(join(REPO_ROOT, pkg.directory, 'package.json'), 'utf8'));
    if (manifest.private !== undefined || manifest.publishConfig?.access !== 'public' || manifest.license !== 'Apache-2.0') {
      throw Error(pkg.name + ' must declare public, Apache-2.0 packaging.');
    }
    return { name: pkg.name, access: 'public', license: 'Apache-2.0' };
  }));
}

async function compareServedFile(path: string) {
  const servedUrl = new URL(path, preview);
  const [local, served] = await Promise.all([
    readFile(join(siteRoot, path)),
    fetch(servedUrl, { redirect: 'error', signal: AbortSignal.timeout(5000) }),
  ]);
  if (!served.ok) throw Error(servedUrl.pathname + ' returned HTTP ' + served.status);
  if (!local.equals(Buffer.from(await served.arrayBuffer()))) throw Error('Preview bytes differ for ' + path);
  return { path, sha256: createHash('sha256').update(local).digest('hex') };
}

const packages = await observe(verifiedTarballs);
const privacy = await observe(publicManifests);
const site = await observe(async () => run('docs:site'));
const siteObservation = (paths: string[]) => site.status === 'verified'
  ? observe(() => Promise.all(paths.map(compareServedFile)))
  : { status: 'unverified', detail: 'The site build failed.' };
const [previewFiles, workingExample, documentation] = await Promise.all([
  siteObservation(['index.html', 'catalog/index.html', 'catalog/mcp-library/index.html']),
  siteObservation(['catalog/recipes/index.html', 'catalog/plan-review/index.html', 'catalog/plan-review/recipe.js']),
  siteObservation(['docs/index.html', 'docs/contributing/commands.html', 'docs/contributing/commands.md']),
]);

if (sourceRevision() !== source) throw Error('The source revision changed while collecting release evidence.');
const appearance = approvalRevision && approvalReference && approvalRevision === source
  ? { status: 'recorded', reference: approvalReference, revision: approvalRevision }
  : { status: 'pending', ...(approvalRevision ? { approvalForAnotherRevision: approvalRevision } : {}) };
const report = {
  source,
  packages,
  preview: { url: preview.origin, files: previewFiles },
  workingExample,
  documentation,
  privacy,
  appearance,
};
await writeFile(resolve(outputArg), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log('Saved ' + resolve(outputArg));
