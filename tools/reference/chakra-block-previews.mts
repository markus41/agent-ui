#!/usr/bin/env node
// Download public design reference images. Usage: node tools/reference/chakra-block-previews.mts <category> <slug> [slug…]
import { Effect, FileSystem } from 'effect';
import * as NodeFileSystem from '@effect/platform-node-shared/NodeFileSystem';
import * as NodeRuntime from '@effect/platform-node-shared/NodeRuntime';
import { join } from 'node:path';

function readPreview(category: string, slug: string) {
  return Effect.tryPromise(async signal => {
    const url = new URL('/_next/image', 'https://pro.chakra-ui.com');
    url.search = new URLSearchParams({
      url: `/images/blocks/${category}/${slug}.webp`, w: '1920', q: '75',
    }).toString();
    const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(90_000)]) });
    if (!response.ok) {
      await response.body?.cancel();
      return undefined;
    }
    return new Uint8Array(await response.arrayBuffer());
  }).pipe(Effect.catch(() => Effect.succeed(undefined)));
}

const program = Effect.gen(function* () {
  const [category, ...slugs] = process.argv.slice(2);
  const segment = /^[a-z0-9][a-z0-9-]*$/i;
  if (!category || !segment.test(category) || !slugs.length || slugs.some(slug => !segment.test(slug))) {
    return yield* Effect.fail(new Error('Usage: node tools/reference/chakra-block-previews.mts <category> <slug> [slug…]'));
  }
  const fs = yield* FileSystem.FileSystem;
  const output = join('.firecrawl', 'previews', category);
  yield* fs.makeDirectory(output, { recursive: true });
  for (const slug of slugs) {
    const image = yield* readPreview(category, slug);
    if (image) yield* fs.writeFile(join(output, `${slug}.webp`), image);
    process.stdout.write(`${slug.padEnd(46)} ${image ? image.byteLength + ' bytes' : 'MISSING (slug or category wrong)'}\n`);
  }
});

NodeRuntime.runMain(program.pipe(Effect.provide(NodeFileSystem.layer)));
