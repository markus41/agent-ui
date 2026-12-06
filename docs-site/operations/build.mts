import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';

const pages = [
  { route: 'inbox', title: 'Inbox', description: 'Triage a message and review exactly where your reply would go.' },
  { route: 'runs', title: 'Investigate a run', description: 'Trace a service run from its latest reported state to the relevant output.' },
  { route: 'records', title: 'Data review', description: 'Compare a record with its latest metric, then review and save a change.' },
];

export async function buildOperations(outDir: string) {
  const source = import.meta.dirname;
  const destination = join(outDir, 'operations');
  const page = await readFile(join(source, 'page.html'), 'utf8');

  await mkdir(destination, { recursive: true });
  await Promise.all([
    copyFile(join(source, 'index.html'), join(destination, 'index.html')),
    copyFile(join(source, 'operations.css'), join(destination, 'operations.css')),
    ...pages.map(async ({ route, title, description }) => {
      const outdir = join(destination, route);
      await mkdir(outdir, { recursive: true });
      await Promise.all([
        writeFile(join(outdir, 'index.html'), page
          .replaceAll('@@ROUTE@@', route)
          .replaceAll('@@TITLE@@', title)
          .replace('@@DESCRIPTION@@', description)),
        build({
          entryPoints: { operation: join(source, `../client/operations/${route}.ts`) },
          outdir,
          bundle: true,
          minify: true,
          target: 'es2022',
          tsconfigRaw: { compilerOptions: {} },
          nodePaths: [join(source, '../../packages/core/node_modules')],
          define: { 'process.env.NODE_ENV': '"production"' },
        }),
      ]);
    }),
  ]);
}
