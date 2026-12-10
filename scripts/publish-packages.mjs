import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PACKAGES, PACKAGE_VERSION, REPO_ROOT, tarballName } from './package-config.mts';
import { spawnCliSync } from './run-cli.mts';

const registry = 'https://registry.npmjs.org';

async function inspectPackage({ name }) {
  const spec = `${name}@${PACKAGE_VERSION}`;
  const path = join(REPO_ROOT, 'artifacts', 'packages', tarballName(name));
  const integrity = 'sha512-' + createHash('sha512').update(await readFile(path)).digest('base64');
  const response = await fetch(`${registry}/${encodeURIComponent(name)}`, {
    headers: { accept: 'application/vnd.npm.install-v1+json' },
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 404) {
    throw new Error(`${name} needs its first npm release before configuring Trusted Publishing.`);
  }
  if (!response.ok) throw new Error(`npm lookup for ${name} returned HTTP ${response.status}.`);

  const { versions } = await response.json();
  const published = versions[PACKAGE_VERSION];
  if (published && published.dist?.integrity !== integrity) {
    throw new Error(`${spec} already exists with different bytes. Prepare a new version.`);
  }
  return { spec, path, published: Boolean(published) };
}

// Check every tarball before the first registry write. PACKAGES is in dependency order.
const packages = await Promise.all(PACKAGES.map(inspectPackage));
for (const { spec, path, published } of packages) {
  if (published) {
    process.stdout.write(`Already published ${spec} with matching integrity.\n`);
    continue;
  }
  const result = spawnCliSync('npm', [
    'publish', path, '--registry', registry, '--access', 'public', '--provenance', '--ignore-scripts',
  ], { cwd: REPO_ROOT, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`npm publish failed for ${spec}.`);
}
