import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';

export async function buildAssemblyReview(outdir: string) {
  const source = import.meta.dirname;
  await build({
    entryPoints: {
      assembly: join(source, '../client/assembly-review/assembly.ts'),
      history: join(source, '../client/assembly-review/run-history.ts'),
    },
    outdir,
    bundle: true,
    minify: true,
    target: 'es2022',
    tsconfigRaw: { compilerOptions: {} },
    nodePaths: [join(source, '../../packages/core/node_modules')],
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  const files = ['index.html', 'assembly.css', 'history.html', 'history.css'];
  await Promise.all(files.map(file => copyFile(join(source, file), join(outdir, file))));
}
