#!/usr/bin/env node
/**
 * Builds the workbench dojo into `tools/dojo/dist/`.
 *
 *     node tools/dojo/build.mts        # or: pnpm docs:dojo
 *
 * Offline, deterministic, idempotent — the same three properties
 * `docs-site/build.mts` holds itself to, and for the same reason: `pnpm docs:dojo`
 * has to produce byte-identical output twice or the gate that says so is
 * theatre. Nothing here reads a clock, a machine path, or the network, and every
 * directory walk is sorted before it is used.
 *
 * ### Routes
 *
 * The output is mounted at `_site/catalog/dojo` by `scripts/vercel-build.mjs`,
 * so `index.html` serves at `/catalog/dojo/` and every widget document at
 * `/catalog/dojo/frames/*`. Those two patterns are agreed and load-bearing —
 * another session is scoping a header carve-out to exactly them — so nothing
 * here invents a third.
 *
 * ### esbuild settings are inherited, not chosen
 *
 * `format: 'iife'`, `target: 'es2022'` and `charset: 'ascii'` plus the escape
 * post-pass come straight from `docs-site/lib/bundle.mts`, which records the
 * three defects each of them paid for: standard decorators no browser ships, a
 * non-ASCII glyph inside a tagged template that no `charset` option reaches, and
 * a module script blocked by CORS on a `file://` document. Changing one of these
 * reintroduces a blank page with an empty console.
 *
 * `nodePaths` points at `tools/node_modules`, which pnpm has already linked all
 * five `@ahling_dev` workspace packages plus `lit` and `zod` into — so the bundle
 * uses the SAME lit instance the built components do. Two lit copies would mean
 * the A2UI tab's `render()` could not update templates the catalog built.
 */
import { build } from 'esbuild';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  SCENARIO_FILE_DIRECTORY,
  SCENARIO_INDEX_PUBLISHED_FILE,
  SCENARIO_INDEX_REPO_PATHS,
  acceptableScenarioFiles,
  readScenarioIndex,
} from './src/scenario-source.ts';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..');
const outDir = join(here, 'dist');

/**
 * Escapes every non-ASCII character.
 *
 * A copy of `docs-site/lib/bundle.mts`'s `escapeNonAscii` rather than an import:
 * `docs-site/**` is frozen pending its own audit, and a build in `tools/` that
 * imports from it would make this lane a consumer of a tree it must not touch.
 */
function escapeNonAscii(source) {
  return [...source]
    .map((character) => {
      const code = character.codePointAt(0) ?? 0;
      if (code < 128) return character;
      return code > 0xffff ? `\\u{${code.toString(16)}}` : `\\u${code.toString(16).padStart(4, '0')}`;
    })
    .join('');
}

/** Every built component directory, sorted, so the generated entry is stable. */
function componentModules() {
  const dir = join(repoRoot, 'packages/core/dist/components');
  if (!existsSync(dir)) {
    throw new Error(
      'tools/dojo: no built components under packages/core/dist/components. ' +
        'Run `node ./scripts/build-packages.mts` first.',
    );
  }
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, `${entry.name}.js`)))
    .map((entry) => entry.name)
    .sort();
}

async function emit(relativePath, contents) {
  const path = join(outDir, relativePath);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, contents, 'utf8');
}

/**
 * Publishes the scenario index and the fixture files it names, when they exist.
 *
 * When they do not — the state of this branch, since `ad999e2` reverted the
 * corpus — nothing is emitted and the page's fetch 404s, which
 * `fetchScenarioIndex` reads as `absent` and the shell renders as its honest
 * empty state. That is the designed path, not a fallback.
 *
 * A `files` entry outside the roots `SCENARIO_FILE_ROOTS` permits is REFUSED,
 * not copied: the index is data owned by another lane, and a build step that
 * copies whatever path its data names is a build step that will one day copy a
 * secret.
 */
async function publishScenarios() {
  const found = SCENARIO_INDEX_REPO_PATHS.map((path) => join(repoRoot, path)).find((path) =>
    existsSync(path),
  );
  if (found === undefined) return { published: false, files: 0, refused: [] };

  const raw = JSON.parse(await readFile(found, 'utf8'));
  await emit(SCENARIO_INDEX_PUBLISHED_FILE, `${JSON.stringify(raw, null, 2)}\n`);

  const index = readScenarioIndex(raw);
  const refused = new Set();
  let copied = 0;

  // Refusals are measured against the RAW document, not the normalised one:
  // `readScenarioIndex` has already dropped anything outside the permitted
  // roots, so asking it again would always answer "nothing was refused".
  const rawEntries = Array.isArray(raw) ? raw : Array.isArray(raw?.scenarios) ? raw.scenarios : [];
  const declared = rawEntries.flatMap((entry) =>
    Array.isArray(entry?.files) ? entry.files.filter((file) => typeof file === 'string') : [],
  );
  for (const candidate of declared) {
    if (acceptableScenarioFiles([candidate]).length === 0) refused.add(candidate);
  }

  if (index.kind === 'published') {
    for (const file of [...new Set(index.scenarios.flatMap((scenario) => scenario.files))].sort()) {
      const source = join(repoRoot, file);
      if (!existsSync(source) || !statSync(source).isFile()) {
        refused.add(file);
        continue;
      }
      await mkdir(dirname(join(outDir, SCENARIO_FILE_DIRECTORY, file)), { recursive: true });
      await cp(source, join(outDir, SCENARIO_FILE_DIRECTORY, file));
      copied += 1;
    }
  }
  return { published: true, files: copied, refused: [...refused].sort() };
}

function page(buildId) {
  // `data-theme` on <html>, exactly as `docs-site/lib/layout.mts` ships it.
  //
  // Without it the workbench chrome resolves `root.css`'s bare `:root`, and
  // `root.css:369-370` says of that palette: "a #060b14 ground under a #3dd6d0
  // teal, which no WagonWorks surface renders". Only the inner `.stage` carried
  // a theme, so the dojo shipped a second brand — its most prominent control,
  // the Export button, in a colour no product ships — while its own header
  // printed "system -> light" over a dark teal page.
  //
  // "system" and not a fixed theme: the chrome follows the OS the way every
  // docs page does, and `applyStage` keeps writing the SELECTED theme onto the
  // stage element, so a person can still preview a dark component on a light
  // workbench. The two are deliberately independent.
  return `<!doctype html>
<html lang="en" data-theme="system">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Workbench dojo</title>
<meta name="description" content="The hosted playground and protocol simulator for the Agent UI Kit framework: AG-UI replay, A2UI payloads and MCP Apps widgets on one shared stage.">
<link rel="stylesheet" href="assets/root.css">
<link rel="stylesheet" href="dojo.css">
</head>
<body>
<main id="dojo">
<noscript>The dojo is a live protocol simulator and needs JavaScript. The catalog documentation renders without it.</noscript>
</main>
<script src="dojo.js"></script>
<!-- ${buildId} -->
</body>
</html>
`;
}

async function main() {
  const packageJson = JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf8'));
  const buildId = `tools/dojo@${packageJson.version}`;

  const components = componentModules();
  if (components.length === 0) {
    throw new Error('tools/dojo: the built catalog has no components to register.');
  }

  const entrySource = [
    '// Generated by tools/dojo/build.mts. One import per built component,',
    '// evaluated for its registerComponent() side effect before the shell asks',
    '// getCatalog() what exists -- the A2UI tab renders through that catalog.',
    ...components.map((name) => `import '../../packages/core/dist/components/${name}/${name}.js';`),
    "import { start } from './src/app.js';",
    '',
    "const mount = document.getElementById('dojo');",
    'if (mount) void start(mount);',
    '',
  ].join('\n');

  const result = await build({
    stdin: {
      contents: entrySource,
      resolveDir: here,
      sourcefile: 'dojo-entry.js',
      loader: 'js',
    },
    bundle: true,
    minify: true,
    format: 'iife',
    target: 'es2022',
    write: false,
    charset: 'ascii',
    /**
     * Supplied so esbuild ignores every `tsconfig.json` it would otherwise
     * discover — specifically `tsconfig.base.json`'s `paths`.
     *
     * Without it, a `.ts` file under `tools/dojo/` has `tools/tsconfig.json`
     * applied, which extends the base and maps `@ahling_dev/agent-ui-core` to
     * `packages/core/src/index.ts`. The 81 component modules are pre-built
     * `.js`, so the same bare specifier resolves through `nodePaths` to
     * `packages/core/dist/index.js`. BOTH copies then land in one bundle, each
     * with its own module-scope component registry (`manifest.ts:354`): the
     * components register into the `dist` one while `getCatalog()` reads the
     * empty `src` one, so `toA2UICatalog(getCatalog())` is `{}` and every A2UI
     * payload fails with `component SurfaceShell is not registered`.
     *
     * That is the duplicate-module-instance failure `vitest.config.ts` already
     * records for the test path, arriving from the build side. `docs-site` never
     * meets it because its client is plain `.js` and no tsconfig applies to it.
     * Found by loading the built page and reading the metafile, which named
     * `packages/core/src/manifest.ts` and `packages/core/dist/manifest.js` side
     * by side.
     */
    tsconfigRaw: {
      compilerOptions: {
        target: 'ES2022',
        useDefineForClassFields: true,
        verbatimModuleSyntax: true,
      },
    },
    define: {
      'process.env.NODE_ENV': '"production"',
      __DOJO_BUILD__: JSON.stringify(buildId),
    },
    nodePaths: [join(repoRoot, 'tools/node_modules')],
  });

  const output = result.outputFiles?.[0];
  if (!output) throw new Error('tools/dojo: esbuild produced no output.');

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  await emit('dojo.js', escapeNonAscii(output.text));
  await emit('index.html', page(buildId));
  await emit('dojo.css', await readFile(join(here, 'dojo.css'), 'utf8'));
  await emit('assets/root.css', await readFile(join(repoRoot, 'packages/tokens/dist/root.css'), 'utf8'));

  const frames = (await readdir(join(here, 'frames'))).filter((name) => name.endsWith('.html')).sort();
  for (const name of frames) {
    await emit(`frames/${name}`, await readFile(join(here, 'frames', name), 'utf8'));
  }

  const scenarios = await publishScenarios();

  process.stdout.write(
    `tools/dojo: ${buildId}\n` +
      `  components registered: ${components.length}\n` +
      `  widget documents:      ${frames.length} (served at /catalog/dojo/frames/*)\n` +
      `  scenario index:        ${
        scenarios.published
          ? `published, ${scenarios.files} fixture file(s) copied`
          : `absent (looked in ${SCENARIO_INDEX_REPO_PATHS.join(', ')}) -- the page renders its empty state`
      }\n` +
      (scenarios.refused.length === 0
        ? ''
        : `  refused files:         ${scenarios.refused.join(', ')}\n`),
  );
}

await main();
