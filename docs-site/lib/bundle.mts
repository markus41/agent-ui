/**
 * Builds the scripts the docs pages load.
 *
 * The esbuild settings are not chosen fresh here -- they are
 * `tools/visual/page.ts`'s, which already paid for three defects that each
 * produced a blank page with an empty console:
 *
 * 1. `target: 'es2022'`. The components use TC39 standard decorators, which
 *    no browser ships. At `esnext` esbuild passes them through verbatim and
 *    the bundle is a syntax error before a single element registers.
 * 2. `charset: 'ascii'` plus a post-pass. esbuild's `charset` option does not
 *    reach inside TAGGED template literals, and every component writes its
 *    markup as `` html`...` `` -- including non-ASCII glyphs. A host serving
 *    the file without a charset header decodes those as latin-1 and the
 *    script dies at parse time. Escaping the built text afterwards is what
 *    actually closes it. Every file this module emits goes through it, not
 *    just the shell: the glyphs live in component markup, so the chunks are
 *    where that defect would come back.
 * 3. `format: 'iife'`. These pages must open straight off disk, and a
 *    `file://` document has a null origin where a `type="module"` script is
 *    blocked by CORS.
 *
 * The entry module is generated rather than checked in, for the same reason
 * the visual harness generates its own: it walks the built components
 * directory and emits one import per component found, so a component added
 * later is documented and mounted with nothing to edit here.
 *
 * WHAT CHANGED, AND WHY (audit row D-P0#1)
 * ----------------------------------------
 * One `assets/docs.js` used to carry every built component -- 1,559,711 B
 * decoded / 289,617 B brotli -- on every page: the home page, the catalog
 * index, the accessibility summary and the tokens page mount no component at
 * all, and a component page mounts exactly one. So this module now emits
 * three kinds of file instead of one:
 *
 * - `assets/docs.js`  -- the SHELL. Classic `<script defer>`, IIFE, the same
 *   filename `lib/layout.mts` has always referenced. It carries the page
 *   chrome (theme, sidebar, search, palette, scroll-spy, the playground and
 *   stage-deck wiring) plus lit, the token helpers and the core registry --
 *   about 40 KB raw / 13 KB brotli -- and NO component.
 * - `assets/chunks/component/<dir>-<hash>.js` -- one ES module per built
 *   component, code-split so the parts several components share are factored
 *   into `assets/chunks/shared/*`. The shell dynamically imports only the
 *   entries the page it is on actually mounts.
 * - `assets/chunks/catalog-<hash>.js` -- every component in ONE classic
 *   script. Two callers: the playground, which mounts all of them and would
 *   otherwise pay 80 separately-compressed files, and any page opened off
 *   `file://`, where a module script cannot load at all (defect 3 above) and
 *   this is what keeps the examples working off disk.
 *
 * Filenames under `chunks/` carry a content hash, so a caching layer can
 * serve them `immutable`. `assets/docs.js` cannot: `build.mjs` writes it and
 * `layout.mts` links it under a fixed name, and neither belongs to this file.
 *
 * The chunk files are written to `docs-site/dist/assets/` by this module, as
 * a deliberate side effect: `build.mjs` emits only the string this function
 * returns, and everything else here would have no way to reach the tree.
 * `build.mjs` empties `dist/` before it calls us, so nothing stale survives.
 *
 * ONE lit, ONE registry
 * ---------------------
 * The shell and the chunks are separate esbuild outputs, so anything both
 * need would otherwise be bundled twice -- and two copies of
 * `packages/core/dist/index.js` means components register into one registry
 * while `getCatalog()` reads the other and NOTHING mounts, while two copies
 * of lit-html means a directive built by one is unrecognised by the other.
 * The shell therefore publishes those modules on `globalThis` under
 * `SHARED_GLOBAL`, and the chunk builds resolve the same specifiers to a
 * generated module that reads them back off it. The export names are not
 * guessed: `sharedExportNames` asks esbuild for them.
 */

import { type BuildOptions, build } from 'esbuild';
import { themeColorGroups } from './theme-color-groups.mts';
import { loadTokenModel } from './tokens.mts';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve as resolvePath } from 'node:path';

import { findComponentModules } from './catalog.mts';

/**
 * Escapes every non-ASCII character to a `\uXXXX` / `\u{...}` escape.
 *
 * Deliberately a copy of `escapeNonAscii` in `tools/visual/page.ts` rather
 * than an import: that file is TypeScript and this generator is plain ESM
 * Node with no compile step. Both forms are valid inside a tagged template's
 * cooked text and inside an identifier, so this is safe to run over the whole
 * bundle without detecting which characters sit inside a tag.
 */
export function escapeNonAscii(source) {
  return [...source]
    .map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      if (code < 128) return ch;
      return code > 0xffff
        ? `\\u{${code.toString(16)}}`
        : `\\u${code.toString(16).padStart(4, '0')}`;
    })
    .join('');
}

/** Where the shell parks the modules the chunks must not bundle a second time. */
const SHARED_GLOBAL = '__AUI_DOCS_SHARED__';

/**
 * The bare specifiers a component module imports that the shell already has.
 *
 * `zod` is deliberately NOT here. Only the components import it, so leaving
 * it to the chunk graph keeps it out of the shell every page loads; esbuild's
 * splitting puts it in one shared chunk that arrives with the first component.
 * The lit entry points, by contrast, all reach `lit-html`, and a second
 * `lit-html` module instance would break `repeat()` and every other directive
 * inside a component -- directives are recognised by identity against the
 * module that renders them.
 */
const SHARED_SPECIFIERS = ['lit', 'lit/decorators.js', 'lit/directives/repeat.js', 'lit/static-html.js'];

/** The key the core registry is published under; not a specifier, it is imported by relative path. */
const CORE_KEY = 'core';

const distAssets = (repoRoot) => join(repoRoot, 'docs-site/dist/assets');
const coreIndexPath = (repoRoot) => join(repoRoot, 'packages/core/dist/index.js');

const baseBuildOptions = (repoRoot: string): BuildOptions & { write: false } => ({
  // The docs consume dist/. Do not redirect published composite imports
  // through the workspace's source-only TypeScript aliases.
  tsconfigRaw: { compilerOptions: {} },
  bundle: true,
  minify: true,
  target: 'es2022',
  charset: 'ascii',
  write: false,
  define: { 'process.env.NODE_ENV': '"production"' },
  // `lit` and `zod` are bare specifiers inside the built component bundles,
  // and pnpm keeps them under packages/core/node_modules rather than at the
  // workspace root. Naming that directory here is what lets the generated
  // entry -- which lives in docs-site/ and so would resolve upward into
  // nothing -- import the SAME lit instance the components do.
  nodePaths: [join(repoRoot, 'packages/core/node_modules')],
  absWorkingDir: repoRoot,
});

/**
 * The export names of each shared module, read out of esbuild rather than
 * written down.
 *
 * A bridge module has to re-export named bindings statically, and a list
 * typed here would go stale the first time lit adds an export -- silently,
 * as a missing import inside one component. `export * from '<spec>'` built
 * to ESM with a metafile makes esbuild answer the question itself.
 */
async function sharedExportNames(repoRoot, specifiers) {
  const options = baseBuildOptions(repoRoot);
  const names = new Map();
  for (const specifier of specifiers) {
    const result = await build({
      ...options,
      minify: false,
      stdin: {
        contents: `export * from ${JSON.stringify(specifier)};\n`,
        resolveDir: join(repoRoot, 'docs-site'),
        sourcefile: 'shared-probe.js',
        loader: 'js',
      },
      format: 'esm',
      metafile: true,
    });
    const exported = Object.values(result.metafile.outputs)[0].exports.filter(
      (name) => name !== 'default' && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name),
    );
    if (exported.length === 0) {
      throw new Error(`docs-site: ${specifier} exported nothing the shell could share with the component chunks.`);
    }
    names.set(specifier, exported.sort());
  }
  return names;
}

/**
 * Redirects the shared specifiers to a module that reads the shell's globals.
 *
 * The generated module is ordinary source, so it bundles into an IIFE as
 * happily as into an ES module -- which is what lets the `file://` fallback
 * (a classic script) use the same components as the split chunks.
 */
function sharedBridge(repoRoot, exportNames) {
  const coreIndex = coreIndexPath(repoRoot);
  return {
    name: 'aui-docs-shared',
    setup(builder) {
      builder.onResolve({ filter: /.*/ }, (args) => {
        if (args.namespace === 'aui-shared') return null;
        if (SHARED_SPECIFIERS.includes(args.path)) return { path: args.path, namespace: 'aui-shared' };
        if (args.path.startsWith('.') && resolvePath(args.resolveDir, args.path) === coreIndex) {
          return { path: coreIndex, namespace: 'aui-shared' };
        }
        return null;
      });
      builder.onLoad({ filter: /.*/, namespace: 'aui-shared' }, (args) => {
        const key = args.path === coreIndex ? CORE_KEY : args.path;
        return {
          contents:
            `const shared = globalThis.${SHARED_GLOBAL}[${JSON.stringify(key)}];\n` +
            `export const { ${exportNames.get(args.path === coreIndex ? coreIndex : args.path).join(', ')} } = shared;\n`,
          loader: 'js',
        };
      });
    },
  };
}

/**
 * Component name -> the directory its module lives in.
 *
 * The docs address an example by the catalog's `name` (`data-entry="Diff\u200bView"`
 * on the page), the module lives at `components/<dir>/<dir>.js`, and the two
 * are not derivable from one another: `DiffView` is `aui-diff` in
 * `components/diff-view/`. `custom-elements.json` states the pairing, so it
 * is read rather than guessed, and a component that cannot be paired throws
 * -- an unmapped component would otherwise silently never mount.
 */
function componentIndex(repoRoot, componentDirs) {
  const dirs = new Set(componentDirs);
  const byName = new Map();
  const cemPath = join(repoRoot, 'packages/core/dist/custom-elements.json');
  if (existsSync(cemPath)) {
    const cem = JSON.parse(readFileSync(cemPath, 'utf8'));
    for (const module of cem.modules ?? []) {
      const match = /^dist\/components\/([^/]+)\/\1\.js$/.exec(module.path ?? '');
      if (!match || !dirs.has(match[1])) continue;
      for (const declaration of module.declarations ?? []) {
        if (declaration.tagName && declaration.name) byName.set(declaration.name, match[1]);
      }
    }
  }

  const catalogPath = join(repoRoot, 'packages/core/dist/catalog.json');
  const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
  const unmapped = [];
  for (const component of catalog.components ?? []) {
    if (byName.has(component.name)) continue;
    const guess = component.tagName.replace(/^aui-/, '');
    if (dirs.has(guess)) byName.set(component.name, guess);
    else unmapped.push(`${component.name} (${component.tagName})`);
  }
  if (unmapped.length > 0) {
    throw new Error(
      'docs-site: no built module could be paired with ' +
        unmapped.join(', ') +
        '. The docs would render an example for a component the page can never load.',
    );
  }
  return byName;
}

/** Writes one esbuild output file, ASCII-escaped, under dist/assets. */
async function emitAsset(repoRoot, relativePath, text) {
  const path = join(distAssets(repoRoot), relativePath);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, escapeNonAscii(text), 'utf8');
}

const contentHash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 8).toUpperCase();

/** `packages/core/dist/components/<dir>/<dir>.js`, the import every pass starts from. */
const moduleFor = (repoRoot, dir) => join(repoRoot, `packages/core/dist/components/${dir}/${dir}.js`);

/**
 * One ES module per component, code-split.
 *
 * `splitting` is what makes this worth doing: the parts many components share
 * (zod, the shared component base) land in `chunks/shared/*` once, so a
 * component page pays its own component plus the shared floor, not 80
 * components.
 */
async function buildComponentChunks(repoRoot, componentDirs, bridge) {
  const result = await build({
    ...baseBuildOptions(repoRoot),
    entryPoints: Object.fromEntries(componentDirs.map((dir) => [dir, moduleFor(repoRoot, dir)])),
    format: 'esm',
    splitting: true,
    outdir: join(distAssets(repoRoot), 'chunks'),
    entryNames: 'component/[name]-[hash]',
    chunkNames: 'shared/[name]-[hash]',
    metafile: true,
    plugins: [bridge],
  });

  const assetsRoot = distAssets(repoRoot);
  const hrefByDir = new Map();
  for (const [outputPath, output] of Object.entries(result.metafile.outputs)) {
    if (!output.entryPoint) continue;
    const dir = componentDirs.find((candidate) => moduleFor(repoRoot, candidate) === resolvePath(repoRoot, output.entryPoint));
    if (dir) hrefByDir.set(dir, relativeAssetHref(assetsRoot, outputPath, repoRoot));
  }

  for (const file of result.outputFiles) {
    await emitAsset(repoRoot, relativeAssetHref(assetsRoot, file.path, repoRoot), file.text);
  }
  return { hrefByDir, files: result.outputFiles.length };
}

/** An `assets/`-relative, forward-slashed href for an esbuild output path. */
function relativeAssetHref(assetsRoot, outputPath, repoRoot) {
  const absolute = resolvePath(repoRoot, outputPath);
  return absolute.slice(assetsRoot.length + 1).split('\\').join('/');
}

/**
 * Every component in one classic script.
 *
 * Not a second copy of the catalog in any meaningful sense -- it is the same
 * modules through the same bridge, so it registers into the same registry the
 * shell reads. It exists because two callers are worse off with 80 files:
 * the playground mounts all of them, and 80 separately-compressed responses
 * compress worse than one; and a page opened off `file://` cannot load a
 * module script at all.
 */
async function buildCatalogScript(repoRoot, componentDirs, bridge) {
  const entrySource = [
    '// Generated by docs-site/lib/bundle.mts. One import per built component,',
    '// evaluated for its registerComponent() side effect. The shell loads this',
    '// file whole on the playground, and off disk where module scripts cannot load.',
    ...componentDirs.map((dir) => `import '../packages/core/dist/components/${dir}/${dir}.js';`),
    '',
  ].join('\n');

  const result = await build({
    ...baseBuildOptions(repoRoot),
    stdin: { contents: entrySource, resolveDir: join(repoRoot, 'docs-site'), sourcefile: 'docs-catalog.js', loader: 'js' },
    format: 'iife',
    plugins: [bridge],
  });
  const text = result.outputFiles?.[0]?.text;
  if (!text) throw new Error('docs-site: esbuild produced no output for the catalog script.');
  const href = `chunks/catalog-${contentHash(text)}.js`;
  await emitAsset(repoRoot, href, text);
  return href;
}

/**
 * The generated shell entry.
 *
 * It publishes the shared modules, works out from the DOM which components
 * this page actually mounts, loads exactly those, and only then hands over to
 * `client/runtime.ts`. On a page with no example the load resolves without a
 * request and `start()` runs in the same task it always did.
 */
function shellEntrySource(manifest, catalogHref, nameByTag) {
  return `// Generated by docs-site/lib/bundle.mts -- the page shell.
//
// No component is imported here. The 80 component modules are separate,
// content-hashed chunks; this entry loads the ones the page in front of it
// mounts and nothing else.
import * as lit from 'lit';
import * as litDecorators from 'lit/decorators.js';
import * as litRepeat from 'lit/directives/repeat.js';
import * as litStaticHtml from 'lit/static-html.js';
import * as core from '../packages/core/dist/index.js';
import { start } from './client/runtime.ts';

// The component chunks resolve these back off the global instead of bundling
// a second copy. Two core registries would mean components register into one
// while getCatalog() reads the other; two lit-htmls would mean a directive
// built in a component is unrecognised by the renderer.
globalThis.${SHARED_GLOBAL} = {
  lit: lit,
  'lit/decorators.js': litDecorators,
  'lit/directives/repeat.js': litRepeat,
  'lit/static-html.js': litStaticHtml,
  ${CORE_KEY}: core,
};

/** Component name -> its chunk, relative to this script. */
const CHUNKS = ${JSON.stringify(manifest, null, 2)};
/** Custom element tag -> catalog name, so an element written into the page
    shell's own markup can be resolved back to the chunk that defines it. */
const NAME_BY_TAG = ${JSON.stringify(nameByTag, null, 2)};
const CATALOG = ${JSON.stringify(catalogHref)};

/* Chunks are addressed relative to THIS script, not to the document: the
   catalog tree serves the same assets/docs.js to pages one and two
   directories deep. */
const scriptUrl =
  (document.currentScript && document.currentScript.src) ||
  (document.querySelector('script[src$="assets/docs.js"]') || {}).src ||
  '';
const assetBase = scriptUrl ? scriptUrl.slice(0, scriptUrl.lastIndexOf('/') + 1) : '';

function loadClassicScript(href) {
  return new Promise(function (resolve, reject) {
    const element = document.createElement('script');
    element.src = assetBase + href;
    element.onload = function () { resolve(); };
    element.onerror = function () { reject(new Error('docs-site: could not load ' + href)); };
    document.head.appendChild(element);
  });
}

/**
 * The component names this page mounts.
 *
 * \`null\` means "all of them": the playground picker can reach every entry,
 * so it takes the whole catalog in one file rather than 80 requests.
 */
function requiredComponents() {
  const initial = document.body.dataset.demoInitial;
  if (initial) return new Set(['SurfaceShell', 'AttachmentChip', initial]);
  if (document.querySelector('script[data-playground-model]')) return null;
  const names = new Set();
  for (const node of document.querySelectorAll('[data-example][data-entry]')) {
    names.add(node.getAttribute('data-entry'));
  }
  // A composed mount names several entries in one attribute: the landing hero
  // renders a transcript, a tool call and an approval inside one shell.
  for (const node of document.querySelectorAll('[data-example][data-compose]')) {
    const listed = (node.getAttribute('data-compose') || '').split(',');
    for (let i = 0; i < listed.length; i += 1) {
      const name = listed[i].trim();
      if (name) names.add(name);
    }
  }
  // The page SHELL is built out of these components too -- the masthead's
  // buttons, the sidebar's filter field, the nav counts. Those are written as
  // markup rather than mounted through an example, so nothing above would find
  // them, and every page would ship an inert aui-button. Resolve them
  // from the tags actually present in the document: a shell that stops using a
  // control stops paying for it, with no list here to fall out of date.
  for (const tag in NAME_BY_TAG) {
    if (!Object.prototype.hasOwnProperty.call(NAME_BY_TAG, tag)) continue;
    if (document.querySelector(tag)) names.add(NAME_BY_TAG[tag]);
  }
  // Every example but SurfaceShell's own mounts inside a aui-surface-shell,
  // exactly as tools/visual/page.ts mounts it -- so an example of anything
  // needs SurfaceShell registered too.
  if (names.size > 0) names.add('SurfaceShell');
  return names;
}

const registeredChunks = new Map();
function loadEntry(name) {
  if (!CHUNKS[name]) return Promise.reject(new Error('Unknown component: ' + name));
  if (!registeredChunks.has(name)) {
    const promise = globalThis.location.protocol === 'file:'
      ? (loadEntry.fileCatalog ??= loadClassicScript(CATALOG))
      : import(/* @vite-ignore */ assetBase + CHUNKS[name]);
    registeredChunks.set(name, promise.catch(function (error) {
      registeredChunks.delete(name);
      if (globalThis.location.protocol === 'file:') loadEntry.fileCatalog = undefined;
      throw error;
    }));
  }
  return registeredChunks.get(name);
}

/* Past this many entries, one classic script beats N module requests -- the
   same trade the playground makes when it needs every entry. The catalog index
   carries a miniature per component and lands well over it. */
const CATALOG_CHUNK_THRESHOLD = 24;

async function loadComponents() {
  if (document.body.dataset.demoInitial) return Promise.all([...requiredComponents()].map(loadEntry));
  const required = requiredComponents();
  if (required === null) return loadClassicScript(CATALOG);
  if (required.size === 0) return undefined;
  if (required.size > CATALOG_CHUNK_THRESHOLD) return loadClassicScript(CATALOG);

  const hrefs = [];
  for (const name of [...required].sort()) {
    if (CHUNKS[name]) hrefs.push(assetBase + CHUNKS[name]);
    else console.warn('docs-site: no component chunk for "' + name + '"');
  }
  try {
    await Promise.all(hrefs.map(function (href) { return import(/* @vite-ignore */ href); }));
  } catch (error) {
    // A file:// document has an opaque origin where a module script is blocked
    // by CORS -- the reason the shell itself is an IIFE. The classic catalog
    // script is the same components in a form a null origin can load.
    await loadClassicScript(CATALOG);
  }
  return undefined;
}

loadComponents()
  .catch(function (error) {
    // The page is static HTML and stays readable; only the live examples are
    // lost, and each says so in place.
    console.warn('docs-site: components could not be loaded', error);
  })
  .then(function () { return start(loadEntry); });
`;
}

export async function buildClientScript(repoRoot, showcase = false) {
  const componentDirs = findComponentModules(repoRoot);
  if (componentDirs.length === 0) {
    throw new Error(
      'docs-site: no built components under packages/core/dist/components. ' +
        'Run `node ./scripts/build-packages.mts` first.',
    );
  }

  const exportNames = await sharedExportNames(repoRoot, [...SHARED_SPECIFIERS, coreIndexPath(repoRoot)]);
  const bridge = sharedBridge(repoRoot, exportNames);

  const chunks = await buildComponentChunks(repoRoot, componentDirs, bridge);
  const catalogHref = await buildCatalogScript(repoRoot, componentDirs, bridge);

  const manifest = {};
  for (const [name, dir] of [...componentIndex(repoRoot, componentDirs)].sort((a, b) => a[0].localeCompare(b[0]))) {
    const href = chunks.hrefByDir.get(dir);
    if (!href) throw new Error(`docs-site: ${name} has no built chunk (expected one for components/${dir}).`);
    manifest[name] = href;
  }

  // Tag -> name, read from the catalog rather than derived: `aui-diff` is
  // `DiffView`, and three more pairs do not kebab-case into one another.
  const catalog = JSON.parse(readFileSync(join(repoRoot, 'packages/core/dist/catalog.json'), 'utf8'));
  const nameByTag = {};
  for (const component of catalog.components ?? []) nameByTag[component.tagName] = component.name;

  const tokenModel = await loadTokenModel(repoRoot);
  const options = baseBuildOptions(repoRoot);
  const scripts = await Promise.all((showcase ? [false, true] : [false]).map(async conversation => {
    const script = await buildShell({ options, tokenModel, manifest, catalogHref, nameByTag, repoRoot, conversation });
    return [conversation ? 'assets/conversation.js' : 'assets/docs.js', script] as const;
  }));
  return scripts;
}

async function buildShell({ options, tokenModel, manifest, catalogHref, nameByTag, repoRoot, conversation }) {
  const result = await build({
    ...options,
    define: {
      ...options.define,
      AUI_DOCS_THEME_GROUPS: JSON.stringify(themeColorGroups(tokenModel.groups)),
      AUI_DOCS_CONVERSATION: String(conversation),
    },
    stdin: {
      contents: shellEntrySource(manifest, catalogHref, nameByTag),
      resolveDir: join(repoRoot, 'docs-site'),
      sourcefile: 'docs-entry.js',
      loader: 'js',
    },
    format: 'iife',
  });

  const output = result.outputFiles?.[0];
  if (!output) throw new Error('docs-site: esbuild produced no output for the client bundle.');
  return escapeNonAscii(output.text);
}
