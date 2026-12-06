import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';

export async function buildCitedQuestions(outdir: string) {
  const source = import.meta.dirname;
  await build({
    entryPoints: { questions: join(source, '../client/cited-questions/bank.ts') },
    outdir,
    bundle: true,
    minify: true,
    target: 'es2022',
    tsconfigRaw: { compilerOptions: {} },
    nodePaths: [join(source, '../../packages/core/node_modules')],
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  await Promise.all(['index.html', 'questions.css'].map(file => copyFile(join(source, file), join(outdir, file))));
}
