import { Effect, FileSystem } from 'effect';
import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem';
import * as NodeRuntime from '@effect/platform-node-shared/NodeRuntime';
import { join } from 'node:path';

const assemble = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const staging = yield* fs.makeTempDirectoryScoped({ directory: '.', prefix: '.site-' });
  const site = join(staging, 'site');
  const catalog = join(site, 'catalog');
  yield* fs.copy('docs-site/dist-program', site);
  yield* fs.copy('docs-site/dist', catalog);
  yield* fs.copy('tools/dojo/dist', join(catalog, 'dojo'));
  yield* fs.remove('_site', { recursive: true, force: true });
  yield* fs.rename(site, '_site');
});

NodeRuntime.runMain(assemble.pipe(Effect.scoped, Effect.provide(NodeFileSystem.layer)));
