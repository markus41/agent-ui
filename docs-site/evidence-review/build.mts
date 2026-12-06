import { createHash } from 'node:crypto';
import { cp, copyFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';
import { buildReports } from './report.mts';
import imagePins from './storyboard-pins.json' with { type: 'json' };

async function verifyPrototypeCaptures(source: string) {
  await Promise.all(Object.entries(imagePins.digests).map(async ([name, expected]) => {
    const bytes = await readFile(join(source, 'captures', name));
    const actual = createHash('sha256').update(bytes).digest('hex');
    if (actual !== expected) throw new Error('Prototype capture checksum differs: ' + name);
  }));
}

export async function buildEvidenceReview(outdir: string) {
  const source = import.meta.dirname;
  const core = join(source, '../../packages/core/node_modules');
  await verifyPrototypeCaptures(source);
  await build({
    entryPoints: {
      review: join(source, '../client/evidence-review/review.ts'),
      storyboard: join(source, '../client/evidence-review/storyboard.ts'),
    },
    outdir,
    bundle: true,
    minify: true,
    target: 'es2022',
    charset: 'ascii',
    tsconfigRaw: { compilerOptions: {} },
    nodePaths: [core],
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  await Promise.all([
    copyFile(join(source, 'index.html'), join(outdir, 'index.html')),
    copyFile(join(source, 'review.css'), join(outdir, 'review.css')),
    copyFile(join(source, 'storyboard.html'), join(outdir, 'storyboard.html')),
    copyFile(join(source, 'storyboard.css'), join(outdir, 'storyboard.css')),
    cp(join(source, 'captures'), join(outdir, 'captures'), { recursive: true }),
    buildReports(outdir),
  ]);
}
