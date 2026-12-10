import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { build } from 'esbuild';
import { reviewQueueView, views, widgetFor } from '../../examples/mcp-workspace/views.mjs';
import { catalogPreviewViews } from '../../examples/mcp-workspace/catalog-views.mjs';
import { catalogPreviewDocument } from '../../examples/mcp-workspace/catalog-preview-document.mjs';
import { recipeViews } from '../../examples/mcp-workspace/recipe-views.mjs';

export async function buildMcpLibrary(outDir: string) {
  const here = import.meta.dirname;
  const root = join(here, '../..');
  const directory = join(outDir, 'mcp-library');
  const temporary = await mkdtemp(join(tmpdir(), 'aui-mcp-library-'));
  try {
    await promisify(execFile)(process.execPath, [join(root, 'scripts/build-widgets.mts'), temporary], { cwd: root });
    const manifest = JSON.parse(await readFile(join(temporary, 'manifest.json'), 'utf8'));
    const catalog = JSON.parse(await readFile(join(root, 'packages/core/dist/catalog.json'), 'utf8'));
    const { recipes } = JSON.parse(await readFile(join(root, 'packages/core/dist/recipes.json'), 'utf8'));
    const entries = [reviewQueueView, ...views, ...recipeViews(recipes), ...catalogPreviewViews(catalog, manifest.widgets)];
    const resources = entries.map(view => {
      const widget = widgetFor(manifest.widgets, view);
      if (!widget || widget.file !== `${widget.id}.html`) throw new Error(`Could not resolve MCP showcase app ${view.name}`);
      return { view, widget };
    });
    for (const keys of [entries.map(view => view.name), resources.map(({ widget }) => widget.resource.uri)]) {
      if (new Set(keys).size !== keys.length) throw new Error('Duplicate MCP showcase tool or resource');
    }
    await mkdir(directory, { recursive: true });
    const apps = await Promise.all(resources.map(async ({ view, widget }) => {
      const source = join(temporary, widget.sourceFile ?? widget.file);
      const destination = join(directory, widget.file);
      if (view.previewTag) {
        const html = await readFile(source, 'utf8');
        await writeFile(destination, catalogPreviewDocument(html, view.previewTag));
      } else {
        await copyFile(source, destination);
      }
      const { text, props } = view.answer(view.sample);
      return {
        name: view.name, title: view.title, description: view.description, widget: widget.resource,
        group: view.previewTag ? 'Catalog components' : 'Working examples',
        ...('component' in view ? { component: view.component } : {}),
        file: widget.file, text, props: 'component' in view ? { state: 'ready', ...props } : props,
      };
    }));
    await Promise.all([
      writeFile(join(directory, 'apps.json'), JSON.stringify(apps)),
      copyFile(join(here, 'index.html'), join(directory, 'index.html')),
      copyFile(join(here, '../showcase-recipes/recipes.css'), join(directory, 'recipes.css')),
      build({
        entryPoints: { gallery: join(here, 'gallery.mjs') },
        outdir: directory, bundle: true, minify: true, target: 'es2022', format: 'esm',
        nodePaths: [join(root, 'tools/node_modules')],
        define: { 'process.env.NODE_ENV': '"production"' },
      }),
    ]);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
